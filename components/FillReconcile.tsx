"use client";

import { useEffect, useState } from "react";
import { loadSignalRecords, SignalRecord } from "@/lib/signalLog";

// 滑價對帳：把「我的實際成交價」（首頁下單卡記的）跟App理論進場價比，看平均差幾點。
// 差值定義：做多 = 我的成交價 - App進場價；做空 = App進場價 - 我的成交價。
// 正數代表我成交得比App理論價差。資料只存在這支手機的瀏覽器裡。
//
// 【誠實揭露】回測壓力測試顯示，每筆額外多付約10點成本，策略優勢就幾乎消失，
// 所以這個平均差值是判斷這套策略對你實際划不划算的重要數字。

interface MyFill {
  refTime: number;
  direction: "LONG" | "SHORT";
  price: number;
  at: number;
}

const STATUS: Record<SignalRecord["status"], string> = { OPEN: "持倉中", WIN: "止盈", LOSS: "止損", EXPIRED: "時間到出場" };

export default function FillReconcile() {
  const [rows, setRows] = useState<{ fill: MyFill; rec: SignalRecord | undefined }[]>([]);

  useEffect(() => {
    let fills: MyFill[] = [];
    try {
      const raw = localStorage.getItem("nq_my_fills_v1");
      fills = raw ? (JSON.parse(raw) as MyFill[]) : [];
    } catch {
      fills = [];
    }
    const recs = loadSignalRecords();
    setRows(
      fills
        .slice()
        .sort((a, b) => b.refTime - a.refTime)
        .map((fill) => ({ fill, rec: recs.find((r) => r.refTime === fill.refTime) }))
    );
  }, []);

  if (rows.length === 0) return null;

  const diffs = rows
    .filter((x) => x.rec)
    .map((x) => (x.fill.direction === "LONG" ? x.fill.price - x.rec!.entryPrice : x.rec!.entryPrice - x.fill.price));
  const avg = diffs.length ? diffs.reduce((a, b) => a + b, 0) / diffs.length : null;

  return (
    <div className="rounded-2xl border border-border bg-panel p-4 mt-4">
      <div className="text-xs text-subtext mb-2">滑價對帳（我的成交 vs App理論價）</div>
      {avg != null && (
        <div className="text-sm mb-3">
          平均差 <span className={`numeric-safe font-semibold ${avg > 0 ? "text-bear" : "text-bull"}`}>{avg >= 0 ? "+" : ""}{avg.toFixed(2)} 點</span>
          <span className="text-xs text-subtext">（{diffs.length} 筆，正數代表我比較差）</span>
        </div>
      )}
      <div className="space-y-2 text-xs">
        {rows.map(({ fill, rec }) => {
          const d = rec ? (fill.direction === "LONG" ? fill.price - rec.entryPrice : rec.entryPrice - fill.price) : null;
          return (
            <div key={fill.refTime} className="flex items-center justify-between gap-2">
              <span className="text-subtext">
                {new Date(fill.refTime * 1000).toLocaleDateString("zh-TW")} {fill.direction === "LONG" ? "做多" : "做空"}
              </span>
              <span className="numeric-safe">
                {fill.price.toFixed(2)}
                {rec ? ` / ${rec.entryPrice.toFixed(2)}（${d! >= 0 ? "+" : ""}${d!.toFixed(2)}，${STATUS[rec.status]}）` : " / App無紀錄"}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}
