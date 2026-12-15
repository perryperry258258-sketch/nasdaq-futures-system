"use client";

import { useEffect, useState } from "react";
import type { LiveSignal } from "@/lib/retestEngine";
import { loadSignalRecords } from "@/lib/signalLog";

// 下單卡：把「已突破等回踩」「已回踩可進場」這兩個階段，直接整理成可以照著掛單的內容，
// 不用自己在進度流程跟數值明細之間拼湊。
//
// 純顯示層，不改任何交易判斷。【誠實揭露】
// - 進場價是參考K棒的邊緣（乾淨水平）。系統判定回踩是看價格有沒有來到「邊緣±5點」內，
//   但你掛的限價單只有「價格真的碰到進場價」才會成交——差1~5點沒碰到就不會成交。
//   2021~2026年5年回測，把「必須真的碰到」當成交條件，結果沒有比較差（見回報說明），
//   所以這張卡的規則是：沒碰到就算沒進場，不追價。
// - 口數計算沒包含手續費與滑價，實際虧損會比顯示的稍多。
// - NQ一點20美元，MNQ一點2美元。

const RISK_KEY = "nq_risk_usd_v1";
const FILLS_KEY = "nq_my_fills_v1";
const LIMIT_KEY = "nq_daily_limit_usd_v1";
const DEFAULT_RISK_USD = 300;

interface MyFill {
  refTime: number;
  direction: "LONG" | "SHORT";
  price: number;
  at: number; // 記錄時間（毫秒）
}

function readFills(): MyFill[] {
  try {
    const raw = localStorage.getItem(FILLS_KEY);
    return raw ? (JSON.parse(raw) as MyFill[]) : [];
  } catch {
    return [];
  }
}

function writeFills(f: MyFill[]) {
  try {
    localStorage.setItem(FILLS_KEY, JSON.stringify(f.slice(-100)));
  } catch {
    /* 無痕模式等情況存不了，不影響其他功能 */
  }
}

function usd(n: number) {
  return `$${Math.round(n).toLocaleString("en-US")}`;
}

export default function OrderCard({ signal }: { signal: LiveSignal }) {
  const [riskUsd, setRiskUsd] = useState<string>(String(DEFAULT_RISK_USD));
  const [fillPrice, setFillPrice] = useState<string>("");
  const [fills, setFills] = useState<MyFill[]>([]);
  const [dailyLimit, setDailyLimit] = useState<string>("");
  const [todayLosses, setTodayLosses] = useState<number>(0);

  useEffect(() => {
    try {
      const r = localStorage.getItem(RISK_KEY);
      if (r) setRiskUsd(r);
    } catch {
      /* ignore */
    }
    try {
      const l = localStorage.getItem(LIMIT_KEY);
      if (l) setDailyLimit(l);
    } catch {
      /* ignore */
    }
    const f = readFills();
    setFills(f);
    // 今天（本機日期）我實際進場、且App紀錄為止損的筆數，用來估算今天已虧多少
    const today = new Date().toDateString();
    const recs = loadSignalRecords();
    setTodayLosses(f.filter((x) => new Date(x.at).toDateString() === today && recs.find((r) => r.refTime === x.refTime)?.status === "LOSS").length);
  }, []);

  const active = signal.state === "WAIT_RETEST" || signal.state === "RETEST_CONFIRMED";
  if (!active || !signal.direction || signal.entryPrice == null || signal.stopLoss == null || signal.takeProfit == null || !signal.riskDistance) {
    return null;
  }

  const isLong = signal.direction === "LONG";
  const risk = signal.riskDistance;
  const riskNum = Number(riskUsd);
  const validRisk = Number.isFinite(riskNum) && riskNum > 0;
  const mnq = validRisk ? Math.floor(riskNum / (risk * 2)) : 0;
  const nq = validRisk ? Math.floor(riskNum / (risk * 20)) : 0;
  const lossAtStop = mnq * risk * 2;
  const gainAtTp = mnq * risk * 2;

  const mine = fills.find((f) => f.refTime === signal.refTime);

  function saveRisk(v: string) {
    setRiskUsd(v);
    try {
      localStorage.setItem(RISK_KEY, v);
    } catch {
      /* ignore */
    }
  }

  function saveLimit(v: string) {
    setDailyLimit(v);
    try {
      localStorage.setItem(LIMIT_KEY, v);
    } catch {
      /* ignore */
    }
  }

  const limitNum = Number(dailyLimit);
  const estTodayLoss = todayLosses * (validRisk ? riskNum : 0);
  const overLimit = Number.isFinite(limitNum) && limitNum > 0 && validRisk && estTodayLoss + lossAtStop > limitNum;

  function recordFill() {
    const p = Number(fillPrice);
    if (!Number.isFinite(p) || p <= 0 || !signal.refTime || !signal.direction) return;
    const next = [...fills.filter((f) => f.refTime !== signal.refTime), { refTime: signal.refTime, direction: signal.direction, price: p, at: Date.now() }];
    setFills(next);
    writeFills(next);
    setFillPrice("");
  }

  function clearFill() {
    const next = fills.filter((f) => f.refTime !== signal.refTime);
    setFills(next);
    writeFills(next);
  }

  const cancelLevel = signal.entryPrice;
  const cancelRule = isLong
    ? `5分K收盤跌回 ${cancelLevel.toFixed(2)} 以下 → 取消限價單，不追`
    : `5分K收盤漲回 ${cancelLevel.toFixed(2)} 以上 → 取消限價單，不追`;

  return (
    <div className="rounded-2xl border border-info/40 bg-info/10 p-4 mb-3">
      <div className="flex items-center justify-between mb-3">
        <span className="text-xs text-subtext">下單卡（限價單）</span>
        <span className={`text-sm font-semibold ${isLong ? "text-bull" : "text-bear"}`}>{isLong ? "買進做多" : "賣出做空"}</span>
      </div>

      <div className="space-y-2 text-sm mb-3">
        <div className="flex items-center justify-between">
          <span className="text-subtext">限價進場</span>
          <span className="numeric-safe font-semibold">{signal.entryPrice.toFixed(2)}</span>
        </div>
        <div className="flex items-center justify-between">
          <span className="text-subtext">止損</span>
          <span className="numeric-safe font-medium text-bear">{signal.stopLoss.toFixed(2)}</span>
        </div>
        <div className="flex items-center justify-between">
          <span className="text-subtext">止盈</span>
          <span className="numeric-safe font-medium text-bull">{signal.takeProfit.toFixed(2)}</span>
        </div>
        <div className="flex items-center justify-between">
          <span className="text-subtext">止損距離</span>
          <span className="numeric-safe font-medium">{risk.toFixed(2)} 點</span>
        </div>
      </div>

      <div className="text-xs leading-relaxed mb-3 rounded-xl bg-panel2 p-3">
        {signal.state === "WAIT_RETEST"
          ? "已突破，等回踩。可以先掛限價單。"
          : "系統判定已回踩。限價單只有價格真的碰到進場價才算成交，沒碰到就是沒進場，不要追價。"}
        <div className="mt-1.5 text-warn">{cancelRule}</div>
      </div>

      <div className="mb-3">
        <label className="text-xs text-subtext block mb-1">這筆最多願意虧（美元）</label>
        <input
          type="number"
          inputMode="decimal"
          value={riskUsd}
          onChange={(e) => saveRisk(e.target.value)}
          className="w-full rounded-xl bg-panel2 border border-border px-3 py-2 text-sm numeric-safe"
        />
        {validRisk && (
          <div className="mt-2 text-sm space-y-1">
            <div className="flex items-center justify-between">
              <span className="text-subtext">建議口數（微型MNQ）</span>
              <span className="numeric-safe font-semibold">{mnq} 口</span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-subtext">建議口數（標準NQ）</span>
              <span className="numeric-safe font-semibold">{nq} 口</span>
            </div>
            {mnq >= 1 ? (
              <div className="text-xs text-subtext">
                MNQ {mnq} 口：碰到止損約虧 <span className="text-bear numeric-safe">{usd(lossAtStop)}</span>，碰到止盈約賺{" "}
                <span className="text-bull numeric-safe">{usd(gainAtTp)}</span>（未含手續費與滑價）
              </div>
            ) : (
              <div className="text-xs text-warn">這個風險金額連1口MNQ都超過（1口約虧 {usd(risk * 2)}），這筆建議不做。</div>
            )}
          </div>
        )}
      </div>

      <div className="mb-3">
        <label className="text-xs text-subtext block mb-1">單日虧損上限（美元，選填）</label>
        <input
          type="number"
          inputMode="decimal"
          value={dailyLimit}
          onChange={(e) => saveLimit(e.target.value)}
          placeholder="例如 600"
          className="w-full rounded-xl bg-panel2 border border-border px-3 py-2 text-sm numeric-safe"
        />
        {overLimit && (
          <div className="mt-2 text-xs text-warn">
            估計今天已虧約 {usd(estTodayLoss)}（我實際進場且止損的 {todayLosses} 筆 × 每筆風險），再碰到止損會超過上限，建議今天不做。
          </div>
        )}
      </div>

      <div className="border-t border-border pt-3">
        <div className="text-xs text-subtext mb-1.5">我的實際成交（用來跟App理論價對帳）</div>
        {mine ? (
          <div className="text-sm flex items-center justify-between">
            <span>
              成交價 <span className="numeric-safe font-semibold">{mine.price.toFixed(2)}</span>
              <span className="text-xs text-subtext">
                {" "}
                （跟App進場價差 {(isLong ? mine.price - signal.entryPrice : signal.entryPrice - mine.price).toFixed(2)} 點，正數代表我的比較差）
              </span>
            </span>
            <button onClick={clearFill} className="text-xs text-subtext underline ml-2 shrink-0">
              刪除
            </button>
          </div>
        ) : (
          <div className="flex gap-2">
            <input
              type="number"
              inputMode="decimal"
              placeholder="我的成交價"
              value={fillPrice}
              onChange={(e) => setFillPrice(e.target.value)}
              className="flex-1 min-w-0 rounded-xl bg-panel2 border border-border px-3 py-2 text-sm numeric-safe"
            />
            <button onClick={recordFill} className="btn-primary px-4 border border-border bg-panel2 text-xs">
              我實際有進場
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
