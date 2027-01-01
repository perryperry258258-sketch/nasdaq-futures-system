import fs from "node:fs";
import path from "node:path";
import { Candle } from "../lib/yahooFutures";
import { runRetestStrategyBacktest, auditRetestStrategy, RetestTrade } from "../lib/retestStrategyLab";
import { NQ_POINT_VALUE_USD } from "../lib/futuresCost";
import { US_MARKET_HOLIDAYS } from "../lib/usMarketHolidays";

// 用內建5年快照重跑回測，對照離線稽核的頭條數字。
// 稽核報告：理想化 +$158,745 / PF 1.53；真實次根開盤 -$45,390 / PF 0.88；
// 真實嚴格限價 -$54,830 / PF 0.90。

const raw = JSON.parse(fs.readFileSync(path.join(process.cwd(), "public/nq-5m-history.json"), "utf8")) as [
  number,
  number,
  number,
  number,
  number,
  number,
][];
const candles: Candle[] = raw.map(([time, open, high, low, close, volume]) => ({ time, open, high, low, close, volume }));

function summarize(trades: RetestTrade[]) {
  const report = auditRetestStrategy(trades, "");
  const netUsd = report.totalPoints * NQ_POINT_VALUE_USD;
  const winsUsd = trades.filter((t) => t.pointsGained > 0).reduce((a, t) => a + t.pointsGained, 0) * NQ_POINT_VALUE_USD;
  const lossUsd = Math.abs(trades.filter((t) => t.pointsGained <= 0).reduce((a, t) => a + t.pointsGained, 0) * NQ_POINT_VALUE_USD);
  const pfUsd = lossUsd > 0 ? winsUsd / lossUsd : Infinity;
  return {
    n: trades.length,
    netUsd: Math.round(netUsd),
    pfUsd: Number(pfUsd.toFixed(2)),
    pfR: Number(report.profitFactor.toFixed(2)),
    winRate: Number(report.winRate.toFixed(1)),
    totalPoints: Number(report.totalPoints.toFixed(1)),
  };
}

function run(fillMode: "limit" | "nextOpen" | "idealized") {
  const trades = runRetestStrategyBacktest("NQ", candles, 60, 1, 0.3, 5, "4h", { fillMode });
  return { fillMode, ...summarize(trades) };
}

const holidayCount = Object.keys(US_MARKET_HOLIDAYS).length;
console.log(`bars=${candles.length} holidays=${holidayCount}`);
console.log("idealized", run("idealized"));
console.log("nextOpen", run("nextOpen"));
console.log("limit", run("limit"));
console.log(`
對照說明：
- 稽核使用當時只有2026-2027的假日清單；本引擎已補齊2021-2027全天休市，交易日較少，數字會有落差。
- 稽核理想化成本是固定來回0.75點；本理想化模式沿用同一套成本函式，但假日清單已更新。
- 真實模式應與稽核同方向、同數量級：淨損益為負、PF < 1。
`);
