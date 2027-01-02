import { Candle } from "./yahooFutures";
import { detectFromOpen, findTodayOpenIdx, checkDataFreshness, WEEKDAYS, MAX_TRACK_BARS } from "./retestCore";
import { getETInfo } from "./etTime";
import { getUsMarketHolidayName } from "./usMarketHolidays";
import { limitFillPrice, simulateExit } from "./fillEngine";

// 即時訊號狀態機。
//
// 驗收修正：偵測邏輯已改為呼叫 lib/retestCore.ts 的 detectFromOpen()，
// 跟回測（lib/retestStrategyLab.ts）共用同一份程式碼，不再是兩份平行邏輯（驗收第1項）。
//
// 【狀態說明】
// DATA_STALE       - 🔴 資料延遲或異常，暫停訊號判斷（驗收第4項）
// NO_SESSION_TODAY - 今天不是交易日（週末），或資料不足
// BEFORE_WINDOW    - 還沒到今天美股開盤時間
// SETUP            - 開盤區間正在形成中
// WATCHING         - Reference Candle已形成，還沒突破
// WAIT_RETEST      - 已突破，正在等待回踩
// RETEST_CONFIRMED - 🟢 回踩確認，A級進場訊號（尚未觸及SL/TP）
// TP_HIT           - 已觸及停利
// SL_HIT           - 已觸及停損
// EXPIRED          - 追蹤時間(4小時)到了，沒有完成整個流程；如果曾經回踩進場，
//                    代表「時間到出場」，exitPrice/exitTime會記錄出場價跟時間
//
// 【驗收第3項再次確認】detectFromOpen() 內部：只有窗口收集滿windowBars根才會選出
// Reference Candle，突破偵測的迴圈從windowEnd才開始——這裡不重新判斷，直接繼承
// retestCore.ts 已經內建的防護。
//
// 【驗收第6項】同一個Reference Candle最多一個交易事件：Reference Candle 綁定「今天的
// 09:30那根K棒」，一天只有一根，所以結構上不可能對同一個Reference Candle重複產生訊號。
//
// 【2026-09修正：回踩容忍度改成固定點數】原本傳給detectFromOpen的retestZonePct被當成
// 百分比計算，在NQ現在28000+的價位下，0.3%換算出來高達87點，遠超過合理的回踩容忍
// 範圍，導致系統在價格根本還沒真正靠近進場水平時就誤判「回踩確認」（實單交易時
// 發現：9/14訊號顯示進場28932，人工看盤價格根本沒回踩到，系統卻已經記錄獲利52點）。
// 現在改成呼叫detectFromOpen時帶上"points"模式，NQ_RETEST_TOLERANCE_POINTS是固定
// 點數，不受NQ價格高低影響。這個數字（5點）是估計值，比典型的riskDistance
// （通常60~150點）小很多，如果之後回測發現退場太嚴格或太寬鬆，這個數字可以再調整。
//
// 【2026-09修正：止盈止損檢查只算到4小時，跟回測一致】原本回踩後的止盈止損檢查
// 迴圈一路掃到最新一根K棒，沒有在4小時(trackEnd)停下來——結果4小時之後才碰到的
// 止盈/止損，也會被記成TP_HIT/SL_HIT，但回測在4小時就已經用收盤價平倉了，兩邊規則
// 不一致。現在迴圈只掃到trackEnd前一根（跟retestStrategyLab.ts完全一樣），時間到
// 就用最後一根的收盤價當出場價（exitPrice），一樣跟回測的TIMEEXIT算法相同。
// 平倉規則本身沒變（2026-09回測比較過「抱到收盤」，沒有比較好，維持4小時）。
//
// 【真實成交】訊號只在K棒收盤後才可執行。預設跟回測一樣：突破確認後在參考水平
// 掛限價，之後已收盤K棒必須嚴格穿越才算成交；成交當根不可記止盈；同根同時碰到
// 止盈止損一律算止損。

const NQ_RETEST_TOLERANCE_POINTS = 5; // 限價模式不用容忍度；保留參數以相容偵測函式

export type SignalState =
  | "DATA_STALE"
  | "NO_SESSION_TODAY"
  | "BEFORE_WINDOW"
  | "SETUP"
  | "WATCHING"
  | "WAIT_RETEST"
  | "RETEST_CONFIRMED"
  | "TP_HIT"
  | "SL_HIT"
  | "EXPIRED";

export interface LiveSignal {
  symbol: string;
  state: SignalState;
  direction: "LONG" | "SHORT" | null;
  refTime: number | null;
  refHigh: number | null;
  refLow: number | null;
  refVolume: number | null;
  breakoutTime: number | null;
  retestTime: number | null;
  entryPrice: number | null;
  stopLoss: number | null;
  takeProfit: number | null;
  riskDistance: number | null;
  currentPrice: number | null;
  distanceToBreakoutPct: number | null; // 現價距離突破線還差幾%（WATCHING狀態時有意義）
  signalTime: number | null; // 進入RETEST_CONFIRMED狀態的時間
  exitPrice?: number | null; // 出場價：TP_HIT=止盈價、SL_HIT=止損價、進場後EXPIRED=4小時最後一根收盤價
  exitTime?: number | null; // 出場那根K棒的時間
  dataAgeMinutes: number | null;
  updatedAt: number;
  closedReason: string | null; // NO_SESSION_TODAY狀態時的具體原因，例如「週末休市」「勞動節休市」
}

// 判斷「現在」（不是資料裡最後一根K棒的時間，是真實的當下）是不是CME期貨休市時間：
// 每週休市（週五17:00 ET收盤，週日18:00 ET才重新開盤）或美股國定假日全天休市
// （lib/usMarketHolidays.ts）。這幾種情況本來就不會有新資料，資料「延遲」是正常
// 現象，不該被當成「資料異常」嚇使用者。
// 回傳具體原因（「週末休市」或「XX休市」），不是布林值，這樣畫面才能顯示明確文字，
// 不是只寫「非交易日」。沒有休市就回傳null。
// 這裡沒有處理每日5-6PM ET的例行維護休市（比較短，且發生機率遇到使用者剛好在
// 那個時間點打開App的機率低很多），這是已知、故意先不處理的簡化，不是遺漏。
function getMarketClosedReason(nowSec: number): string | null {
  const info = getETInfo(nowSec);
  const minutesNow = info.hour * 60 + info.minute;
  const fridayCloseMinutes = 17 * 60; // 週五17:00 ET
  const sundayOpenMinutes = 18 * 60; // 週日18:00 ET
  const holidayName = getUsMarketHolidayName(info.year, info.month, info.day);
  if (holidayName) return `${holidayName}休市`;
  if (info.weekday === "Sat") return "週末休市";
  if (info.weekday === "Fri" && minutesNow >= fridayCloseMinutes) return "週末休市";
  if (info.weekday === "Sun" && minutesNow < sundayOpenMinutes) return "週末休市";
  return null;
}

export function evaluateLiveSignal(
  symbol: string,
  candles5mRaw: Candle[],
  windowMinutes: 30 | 60 | 90 | 120,
  tpMultiple: number,
  retestZonePct: number
): LiveSignal {
  // 驗收修正：Binance /klines 沒指定 endTime 時，回傳的最後一根K棒可能還在成型中
  // （收盤價=即時價格，還沒走完5分鐘），如果拿它當「已收盤」資料判斷，會讓同一段
  // 歷史在不同次輪詢得出不同結論（這次判定可以進場、下次重算又變已過期）。
  // 2年回測完全不會遇到這個問題，因為回測資料本來就都是已經收盤的歷史K棒——
  // 這裡丟掉還沒真正收盤的最後一根，讓即時引擎看到的資料型態跟回測一致，
  // 沒有改變任何策略規則（Reference Candle/突破/回踩/Entry/SL/TP算法完全不動）。
  //
  // 【2026-12修正：NQ資料源是有15-20分鐘延遲的Yahoo】原本只在「最後一根的開始時間
  // +5分鐘 > 現在」才丟掉最後一根，但Yahoo延遲時，最後一根的時間早就過了5分鐘，
  // 這個判斷永遠不成立，沒有丟掉，結果還沒定稿的K棒被當成已收盤，導致12/7、12/9
  // 出現「A級進場訊號」之後又變「已過期」（回踩被抹掉）。這裡改成：有資料就一律
  // 丟掉最後一根，確保回踩判斷只用已經走完的K棒。代價是訊號最多晚5分鐘出現。
  const nowSec = Date.now() / 1000;
  const candles5m = candles5mRaw.length > 0 ? candles5mRaw.slice(0, -1) : candles5mRaw;

  // 資料新鮮度要看「資料源最新的一根」，不是丟掉最後一根之後的那根——否則上面多丟的
  // 那一根（5分鐘）會白白吃掉新鮮度額度（上限35分鐘），Yahoo延遲一大就誤判成資料太舊。
  const freshness = checkDataFreshness(candles5mRaw);
  const base: LiveSignal = {
    symbol,
    state: "NO_SESSION_TODAY",
    direction: null,
    refTime: null,
    refHigh: null,
    refLow: null,
    refVolume: null,
    breakoutTime: null,
    retestTime: null,
    entryPrice: null,
    stopLoss: null,
    takeProfit: null,
    riskDistance: null,
    currentPrice: candles5m.length ? candles5m[candles5m.length - 1].close : null,
    distanceToBreakoutPct: null,
    signalTime: null,
    exitPrice: null,
    exitTime: null,
    dataAgeMinutes: freshness.ageMinutes,
    updatedAt: Date.now(),
    closedReason: null,
  };

  const closedReason = getMarketClosedReason(nowSec);
  if (closedReason) {
    return { ...base, state: "NO_SESSION_TODAY", closedReason };
  }
  if (candles5m.length === 0) return { ...base, state: "DATA_STALE" };
  if (!freshness.fresh) return { ...base, state: "DATA_STALE" };

  const openIdx = findTodayOpenIdx(candles5m);
  if (openIdx === -1) {
    // 用最後一根K棒判斷是不是週末（非交易日）還是單純還沒到開盤時間
    return { ...base, state: "BEFORE_WINDOW" };
  }

  const windowBars = windowMinutes / 5;
  const det = detectFromOpen(candles5m, openIdx, windowBars, NQ_RETEST_TOLERANCE_POINTS, "points", "limit");

  if (det.windowIncomplete) return { ...base, state: "SETUP" };

  const currentPrice = candles5m[candles5m.length - 1].close;

  if (det.breakoutIdx === null) {
    const expired = candles5m.length - 1 >= det.windowEnd + 48;
    const distPct = det.refHigh && det.refLow
      ? Math.min(
          Math.abs((det.refHigh - currentPrice) / currentPrice) * 100,
          Math.abs((currentPrice - det.refLow) / currentPrice) * 100
        )
      : null;
    return {
      ...base,
      state: expired ? "EXPIRED" : "WATCHING",
      refTime: det.refCandle?.time ?? null,
      refHigh: det.refHigh,
      refLow: det.refLow,
      refVolume: det.refCandle?.volume ?? null,
      distanceToBreakoutPct: distPct,
      currentPrice,
    };
  }

  const refLevel = det.direction === "LONG" ? det.refHigh! : det.refLow!;

  // 【2026-09修正：跟crypto版本同步】進場價/止損/止盈其實在「已突破」的當下就能
  // 算出來（方向已知、Reference Candle高低點已知），不需要等回踩確認才算——這裡
  // 把計算提前到WAIT_RETEST也能用，純粹是「什麼時候把已經算好的數字顯示出來」的
  // UI決定，不是新增或改變策略邏輯，止損/止盈的算法完全沒有變動。crypto版本本來
  // 就有這個修正，NQ這邊當初沒有同步到，導致「已突破、等回踩」階段畫面上看不到
  // 進出場點位，這次補齊。
  const entryPrice = refLevel;
  const stopLoss = det.direction === "LONG" ? det.refLow! : det.refHigh!;
  const riskDistance = Math.abs(entryPrice - stopLoss);
  const takeProfit =
    riskDistance > 0
      ? det.direction === "LONG"
        ? entryPrice + riskDistance * tpMultiple
        : entryPrice - riskDistance * tpMultiple
      : null;

  if (det.retestBarIdx === null) {
    const expired = candles5m.length - 1 >= det.breakoutIdx + 48;
    const state: SignalState = det.closedBackThrough ? "EXPIRED" : expired ? "EXPIRED" : "WAIT_RETEST";
    return {
      ...base,
      state,
      direction: det.direction,
      refTime: det.refCandle?.time ?? null,
      refHigh: det.refHigh,
      refLow: det.refLow,
      refVolume: det.refCandle?.volume ?? null,
      breakoutTime: candles5m[det.breakoutIdx].time,
      currentPrice,
      entryPrice: riskDistance > 0 ? entryPrice : null,
      stopLoss: riskDistance > 0 ? stopLoss : null,
      takeProfit,
      riskDistance: riskDistance > 0 ? riskDistance : null,
    };
  }

  if (riskDistance <= 0) {
    return {
      ...base,
      state: "EXPIRED",
      direction: det.direction,
      refHigh: det.refHigh,
      refLow: det.refLow,
      currentPrice,
    };
  }

  // 止盈止損只檢查到4小時追蹤窗口的最後一根（trackEnd前一根），跟回測完全一樣。
  // 成交當根不可記止盈；同根同時碰到止盈與止損一律算止損。
  const trackLimit = Math.min(det.trackEnd, candles5m.length);
  const trackComplete = candles5m.length >= det.breakoutIdx + MAX_TRACK_BARS;
  const fillBar = candles5m[det.retestBarIdx];
  const filledEntry = det.direction ? limitFillPrice(det.direction, fillBar, entryPrice) : entryPrice;
  let state: SignalState = "RETEST_CONFIRMED";
  let exitPrice: number | null = null;
  let exitTime: number | null = null;
  if (det.direction && takeProfit != null) {
    const sim = simulateExit(candles5m, det.direction, stopLoss, takeProfit, det.retestBarIdx, trackLimit, true, true);
    if (sim.result === "LOSS") {
      state = "SL_HIT";
      exitPrice = sim.exitPrice;
      exitTime = candles5m[sim.exitIndex].time;
    } else if (sim.result === "WIN") {
      state = "TP_HIT";
      exitPrice = sim.exitPrice;
      exitTime = candles5m[sim.exitIndex].time;
    } else if (trackComplete) {
      state = "EXPIRED";
      exitPrice = sim.exitPrice;
      exitTime = candles5m[sim.exitIndex].time;
    }
  }

  return {
    symbol,
    state,
    direction: det.direction,
    refTime: det.refCandle?.time ?? null,
    refHigh: det.refHigh,
    refLow: det.refLow,
    refVolume: det.refCandle?.volume ?? null,
    breakoutTime: candles5m[det.breakoutIdx].time,
    retestTime: candles5m[det.retestBarIdx].time,
    entryPrice: filledEntry,
    stopLoss,
    takeProfit,
    riskDistance,
    currentPrice,
    distanceToBreakoutPct: 0,
    signalTime: candles5m[det.retestBarIdx].time,
    exitPrice,
    exitTime,
    dataAgeMinutes: freshness.ageMinutes,
    updatedAt: Date.now(),
    closedReason: null,
  };
}

export const STATE_INFO: Record<SignalState, { emoji: string; label: string }> = {
  DATA_STALE: { emoji: "🔴", label: "資料異常，暫停訊號判斷" },
  NO_SESSION_TODAY: { emoji: "⚪", label: "非交易日" },
  BEFORE_WINDOW: { emoji: "⚪", label: "尚未開盤" },
  SETUP: { emoji: "🟡", label: "開盤區間形成中" },
  WATCHING: { emoji: "🔵", label: "觀察突破中" },
  WAIT_RETEST: { emoji: "🟠", label: "已突破，等待回踩" },
  RETEST_CONFIRMED: { emoji: "🟢", label: "A級進場訊號" },
  TP_HIT: { emoji: "🟢", label: "已觸及停利" },
  SL_HIT: { emoji: "🔴", label: "已觸及停損" },
  EXPIRED: { emoji: "⚪", label: "已過期" },
};
