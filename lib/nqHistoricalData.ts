import { Candle } from "./yahooFutures";

// 讀取內建的NQ歷史5分鐘K線快照（public/nq-5m-history.json）。
// 這份資料是2026年9月向Databento付費購買的NQ期貨連續合約真實歷史，
// 涵蓋 2021-09-10 ~ 2026-09-09（5年）。連續合約的展期規則：每一天用
// 「當天成交量最大」的那口合約當作主力（業界常見的volume-based roll），
// 不是用固定天數展期。
//
// 【重要限制，誠實揭露】
// - 這是「當時買的那份」的固定快照，不會自動更新，之後新增的交易日不會出現在這裡。
//   回測結果永遠只反映到2026-09-09為止的歷史，想涵蓋更新的資料要重新買一次、
//   重新產生這份檔案。
// - 展期前後幾天，價格可能因為兩口合約的價差(基差)出現不連續的跳動，這是連續合約
//   的正常現象，不是資料錯誤。
// - 原始1分鐘CSV有298MB，處理成5分鐘K棒後仍有17MB多，檔案裡每筆資料用精簡陣列格式
//   [time, open, high, low, close, volume]，不是物件，減少檔案大小、加快讀取。
// - 快照本身含週末以外的交易日資料。回測與即時引擎會再用 lib/usMarketHolidays.ts
//   排除NYSE全天休市日（2021–2027），因為策略綁定美股09:30開盤。

let cachedCandles: Candle[] | null = null;

export async function loadNqHistoricalCandles(): Promise<Candle[]> {
  if (cachedCandles) return cachedCandles;
  const res = await fetch("/nq-5m-history.json");
  if (!res.ok) throw new Error(`讀取內建歷史資料失敗：HTTP ${res.status}`);
  const raw: [number, number, number, number, number, number][] = await res.json();
  cachedCandles = raw.map(([time, open, high, low, close, volume]) => ({ time, open, high, low, close, volume }));
  return cachedCandles;
}

export const NQ_HISTORY_INFO = {
  startTime: 1631232000, // 2021-09-10 00:00 UTC
  endTime: 1788998100, // 2026-09-09 23:55 UTC
  boughtAt: "2026-09-10",
  source: "Databento GLBX.MDP3, NQ連續合約(volume-based roll), ohlcv-1m 合併為5分鐘",
};
