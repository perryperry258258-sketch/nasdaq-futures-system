import { Candle } from "./yahooFutures";

const YAHOO_BASE = "https://query1.finance.yahoo.com/v8/finance/chart";
const UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36";
const BAR_SECONDS = 300;

export function dropUnclosedFiveMin(candles: Candle[], nowSec = Math.floor(Date.now() / 1000)): Candle[] {
  return candles.filter((c) => c.time + BAR_SECONDS <= nowSec);
}

async function fetchYahooRange(symbol: string, interval: string, range: string): Promise<Candle[]> {
  const url = `${YAHOO_BASE}/${encodeURIComponent(symbol)}?interval=${interval}&range=${range}`;
  const res = await fetch(url, { headers: { "User-Agent": UA }, cache: "no-store" });
  if (!res.ok) throw new Error(`Yahoo回應 HTTP ${res.status}`);
  const data = await res.json();
  const result = data?.chart?.result?.[0];
  if (!result) {
    const errMsg = data?.chart?.error?.description ?? "Yahoo沒有回傳資料";
    throw new Error(errMsg);
  }

  const timestamps: number[] = result.timestamp ?? [];
  const quote = result.indicators?.quote?.[0] ?? {};
  const opens: (number | null)[] = quote.open ?? [];
  const highs: (number | null)[] = quote.high ?? [];
  const lows: (number | null)[] = quote.low ?? [];
  const closes: (number | null)[] = quote.close ?? [];
  const volumes: (number | null)[] = quote.volume ?? [];

  let candles = timestamps
    .map((t, i) => ({
      time: t,
      open: opens[i],
      high: highs[i],
      low: lows[i],
      close: closes[i],
      volume: volumes[i] ?? 0,
    }))
    .filter((c) => c.open != null && c.high != null && c.low != null && c.close != null) as Candle[];

  if (interval === "5m") {
    candles = candles.filter((c) => c.time % 300 === 0);
  }
  return candles;
}

export async function fetchPaperH1aCandles(nowSec = Math.floor(Date.now() / 1000)): Promise<{
  candles: Candle[];
  source: string;
}> {
  const ranges = ["60d", "3mo", "1mo"];
  const errors: string[] = [];
  for (const range of ranges) {
    try {
      const raw = await fetchYahooRange("NQ=F", "5m", range);
      const candles = dropUnclosedFiveMin(raw, nowSec);
      if (candles.length > 0) {
        return { candles, source: `yahoo:NQ=F:5m:${range}` };
      }
      errors.push(`${range} 回傳空資料`);
    } catch (err) {
      errors.push(`${range} ${(err as Error).message}`);
    }
  }
  throw new Error(`無法取得 Yahoo NQ=F 5分K：${errors.join("；")}`);
}
