import { Candle } from "./yahooFutures";
import { getETInfo } from "./etTime";
import { CostConfig, FillKind, resolveCostConfig, roundTripCostPoints, tradeCostPoints } from "./futuresCost";
import { detectFromOpen, FillMode, WEEKDAYS, MAX_TRACK_BARS } from "./retestCore";
import { isUsMarketHoliday } from "./usMarketHolidays";
import { limitFillPrice, simulateExit } from "./fillEngine";

// 回踩策略 Phase 3 — 真正的TP/SL交易模擬。
//
// 偵測邏輯（Reference Candle選法/突破/回踩）呼叫 lib/retestCore.ts 的 detectFromOpen()，
// 跟即時引擎（lib/retestEngine.ts）共用同一份程式碼。
//
// 【預設成交：真實限價】
// - 決策只用已收盤K棒。
// - 突破收盤確認後，在參考水平掛限價；之後K棒必須嚴格穿越才成交。
// - 成交當根不可記止盈；同一根同時碰到止盈與止損一律算止損。
// - 限價成交滑價0；停損／時間出場／市價進場預設滑價1 tick；手續費預設每邊$2.50。
//
// 可選 fillMode：
// - "limit"（預設）：掛限價等嚴格穿越
// - "nextOpen"：回踩收盤確認後，下一根開盤市價進場
// - "idealized"：舊版理想化規則，畫面須標示「理想化（不可實現）」

const DEFAULT_RETEST_ZONE_PCT = 0.3;
const DEFAULT_NQ_RETEST_TOLERANCE_POINTS = 5;

export type ExitMode = "4h" | "close";
export type { FillMode };
const US_CASH_CLOSE_MINUTES = 16 * 60; // 美東16:00

function findCashCloseEnd(candles: Candle[], startIdx: number): number {
  const startInfo = getETInfo(candles[startIdx].time);
  let j = startIdx;
  while (j < candles.length) {
    const info = getETInfo(candles[j].time);
    if (info.year !== startInfo.year || info.month !== startInfo.month || info.day !== startInfo.day) break;
    if (info.hour * 60 + info.minute >= US_CASH_CLOSE_MINUTES) break;
    j++;
  }
  return j;
}

export interface RetestTrade {
  symbol: string;
  direction: "LONG" | "SHORT";
  refTime: number;
  refHigh: number;
  refLow: number;
  refVolume: number;
  breakoutTime: number;
  retestTime: number;
  retestPrice: number;
  entryTime: number;
  exitTime: number;
  entryPrice: number;
  stopLoss: number;
  takeProfit: number;
  rMultiple: number;
  riskDistance: number;
  pointsGained: number;
  result: "WIN" | "LOSS" | "TIMEEXIT";
}

export interface BacktestRunOptions {
  fillMode?: FillMode;
  cost?: Partial<CostConfig>;
}

export function runRetestStrategyBacktest(
  symbol: string,
  candles5m: Candle[],
  windowMinutes: 30 | 60 | 90 | 120,
  tpMultiple: number,
  retestZonePct: number = DEFAULT_RETEST_ZONE_PCT,
  retestTolerancePoints: number = DEFAULT_NQ_RETEST_TOLERANCE_POINTS,
  exitMode: ExitMode = "4h",
  options: BacktestRunOptions = {}
): RetestTrade[] {
  const trades: RetestTrade[] = [];
  const windowBars = windowMinutes / 5;
  const fillMode: FillMode = options.fillMode ?? "limit";
  const cost = resolveCostConfig(options.cost);

  for (let i = 0; i < candles5m.length - windowBars - MAX_TRACK_BARS; i++) {
    const info = getETInfo(candles5m[i].time);
    if (info.hour !== 9 || info.minute !== 30 || !WEEKDAYS.includes(info.weekday) || isUsMarketHoliday(info.year, info.month, info.day)) continue;

    const windowBarsArr = candles5m.slice(i, i + windowBars);
    if (windowBarsArr.length < windowBars) continue;
    let contiguous = true;
    for (let k = 1; k < windowBarsArr.length; k++) {
      if (windowBarsArr[k].time - windowBarsArr[k - 1].time !== 300) {
        contiguous = false;
        break;
      }
    }
    if (!contiguous) continue;

    const det = detectFromOpen(candles5m, i, windowBars, retestTolerancePoints, "points", fillMode);
    if (det.windowIncomplete || !det.refCandle || det.retestBarIdx === null || !det.direction || det.breakoutIdx === null) {
      continue;
    }

    const { refCandle, refHigh, refLow, direction, breakoutIdx, retestBarIdx, trackEnd } = det;
    const refLevel = direction === "LONG" ? refHigh! : refLow!;
    const stopLoss = direction === "LONG" ? refLow! : refHigh!;
    const riskDistance = Math.abs(refLevel - stopLoss);
    if (riskDistance <= 0) continue;

    let entryIdx = retestBarIdx;
    let entryPrice = refLevel;
    let entryKind: FillKind = "LIMIT";
    let sameBarNoTP = true;
    let strictLimitTP = true;

    if (fillMode === "limit") {
      const fillBar = candles5m[retestBarIdx];
      entryPrice = limitFillPrice(direction, fillBar, refLevel);
      entryKind = "LIMIT";
      sameBarNoTP = true;
    } else if (fillMode === "nextOpen") {
      entryIdx = retestBarIdx + 1;
      if (entryIdx >= candles5m.length) continue;
      entryPrice = candles5m[entryIdx].open;
      entryKind = "MARKET";
      sameBarNoTP = false; // 次根開盤已進場，該根其餘路徑可以碰到止盈
    } else {
      entryPrice = refLevel;
      entryKind = "MARKET";
      sameBarNoTP = false;
      strictLimitTP = false;
    }

    // 止盈／止損綁在參考水平與參考區間，不因跳空改善的成交價而移動。
    const takeProfit =
      direction === "LONG" ? refLevel + riskDistance * tpMultiple : refLevel - riskDistance * tpMultiple;

    if (fillMode === "nextOpen") {
      if (direction === "LONG" && (entryPrice >= takeProfit || entryPrice <= stopLoss)) continue;
      if (direction === "SHORT" && (entryPrice <= takeProfit || entryPrice >= stopLoss)) continue;
    }

    let exitLimit = trackEnd;
    if (exitMode === "close") {
      exitLimit = findCashCloseEnd(candles5m, entryIdx);
      if (exitLimit <= entryIdx) continue;
    }

    let result: RetestTrade["result"] = "TIMEEXIT";
    let exitIndex = entryIdx;
    let exitPrice = candles5m[entryIdx].close;

    if (fillMode === "idealized") {
      for (let j = entryIdx; j < exitLimit; j++) {
        const bar = candles5m[j];
        if (direction === "LONG") {
          if (bar.low <= stopLoss) {
            exitIndex = j;
            exitPrice = stopLoss;
            result = "LOSS";
            break;
          }
          if (bar.high >= takeProfit) {
            exitIndex = j;
            exitPrice = takeProfit;
            result = "WIN";
            break;
          }
        } else {
          if (bar.high >= stopLoss) {
            exitIndex = j;
            exitPrice = stopLoss;
            result = "LOSS";
            break;
          }
          if (bar.low <= takeProfit) {
            exitIndex = j;
            exitPrice = takeProfit;
            result = "WIN";
            break;
          }
        }
        exitIndex = j;
        exitPrice = bar.close;
      }
    } else {
      const sim = simulateExit(candles5m, direction, stopLoss, takeProfit, entryIdx, exitLimit, sameBarNoTP, strictLimitTP);
      result = sim.result;
      exitIndex = sim.exitIndex;
      exitPrice = sim.exitPrice;
    }

    const grossPoints = direction === "LONG" ? exitPrice - entryPrice : entryPrice - exitPrice;
    const exitKind: FillKind = result === "WIN" ? "LIMIT" : "MARKET";
    const costPoints =
      fillMode === "idealized" ? roundTripCostPoints(cost) : tradeCostPoints(entryKind, exitKind, cost);
    const pointsGained = grossPoints - costPoints;
    const rMultiple = pointsGained / riskDistance;
    const retestBar = candles5m[retestBarIdx];
    const retestPrice = direction === "LONG" ? retestBar.low : retestBar.high;

    trades.push({
      symbol,
      direction,
      refTime: refCandle.time,
      refHigh: refHigh!,
      refLow: refLow!,
      refVolume: refCandle.volume,
      breakoutTime: candles5m[breakoutIdx].time,
      retestTime: candles5m[retestBarIdx].time,
      retestPrice,
      entryTime: candles5m[entryIdx].time,
      exitTime: candles5m[exitIndex].time,
      entryPrice,
      stopLoss,
      takeProfit,
      rMultiple,
      riskDistance,
      pointsGained,
      result,
    });

    i = exitIndex;
  }

  return trades;
}

export interface RetestStrategyReport {
  label: string;
  tradeCount: number;
  winRate: number;
  completedTrades: number;
  expectancy: number;
  profitFactor: number;
  maxDrawdownR: number;
  maxConsecutiveLosses: number;
  totalPoints: number;
  avgWinPoints: number;
  avgLossPoints: number;
  maxDrawdownPoints: number;
}

export function auditRetestStrategy(trades: RetestTrade[], label: string): RetestStrategyReport {
  const n = trades.length;
  const wins = trades.filter((t) => t.result === "WIN");
  const losses = trades.filter((t) => t.result === "LOSS");
  const completed = wins.length + losses.length;
  const winRate = completed ? (wins.length / completed) * 100 : 0;
  const expectancy = n ? trades.reduce((a, t) => a + t.rMultiple, 0) / n : 0;
  const grossWin = trades.filter((t) => t.rMultiple > 0).reduce((a, t) => a + t.rMultiple, 0);
  const grossLoss = Math.abs(trades.filter((t) => t.rMultiple <= 0).reduce((a, t) => a + t.rMultiple, 0));
  const profitFactor = grossLoss > 0 ? grossWin / grossLoss : grossWin > 0 ? Infinity : 0;

  const totalPoints = trades.reduce((a, t) => a + t.pointsGained, 0);
  const winsForPoints = trades.filter((t) => t.pointsGained > 0);
  const lossesForPoints = trades.filter((t) => t.pointsGained <= 0);
  const avgWinPoints = winsForPoints.length ? winsForPoints.reduce((a, t) => a + t.pointsGained, 0) / winsForPoints.length : 0;
  const avgLossPoints = lossesForPoints.length ? lossesForPoints.reduce((a, t) => a + t.pointsGained, 0) / lossesForPoints.length : 0;

  let cum = 0;
  let peak = 0;
  let maxDD = 0;
  let cumPoints = 0;
  let peakPoints = 0;
  let maxDDPoints = 0;
  let consec = 0;
  let maxConsec = 0;
  trades.forEach((t) => {
    cum += t.rMultiple;
    if (cum > peak) peak = cum;
    const dd = peak - cum;
    if (dd > maxDD) maxDD = dd;

    cumPoints += t.pointsGained;
    if (cumPoints > peakPoints) peakPoints = cumPoints;
    const ddPoints = peakPoints - cumPoints;
    if (ddPoints > maxDDPoints) maxDDPoints = ddPoints;

    if (t.rMultiple <= 0) {
      consec++;
      if (consec > maxConsec) maxConsec = consec;
    } else {
      consec = 0;
    }
  });

  return {
    label,
    tradeCount: n,
    winRate,
    completedTrades: completed,
    expectancy,
    profitFactor,
    maxDrawdownR: maxDD,
    maxConsecutiveLosses: maxConsec,
    totalPoints,
    avgWinPoints,
    avgLossPoints,
    maxDrawdownPoints: maxDDPoints,
  };
}

export const RETEST_STRATEGY_TP_OPTIONS = [1, 1.5, 2, 3];
export const RETEST_STRATEGY_DURATION_OPTIONS = [
  { label: "90天", days: 90 },
  { label: "180天（約半年）", days: 180 },
  { label: "365天（約1年）", days: 365 },
  { label: "730天（約2年，非常久，務必保持螢幕開啟）", days: 730 },
];

export function splitTrainValOOS(trades: RetestTrade[]): {
  train: RetestTrade[];
  validation: RetestTrade[];
  oos: RetestTrade[];
} {
  const sorted = [...trades].sort((a, b) => a.entryTime - b.entryTime);
  const trainEnd = Math.floor(sorted.length * 0.6);
  const valEnd = Math.floor(sorted.length * 0.8);
  return {
    train: sorted.slice(0, trainEnd),
    validation: sorted.slice(trainEnd, valEnd),
    oos: sorted.slice(valEnd),
  };
}
