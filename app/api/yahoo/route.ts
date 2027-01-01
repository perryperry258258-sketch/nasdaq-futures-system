import { NextRequest, NextResponse } from "next/server";

// 伺服器端代理（Next.js API Route，跑在 Vercel 的 serverless function 裡）。
//
// 為什麼需要這一層，跟原本crypto-trading-system直接在瀏覽器呼叫Binance不一樣：
// Binance的公開API允許瀏覽器直接跨網域呼叫（CORS開放），Yahoo Finance的非官方端點
// 不是設計給瀏覽器直接呼叫的，從手機瀏覽器直接fetch大機率會被CORS擋掉。
// 這裡讓「伺服器」（Vercel serverless function）去呼叫Yahoo，瀏覽器只呼叫我們自己的
// /api/yahoo，沒有跨網域問題。
//
// 【誠實揭露】
// - Yahoo這個端點是非官方的，沒有文件保證、隨時可能改格式或擋IP，這是免費的代價
// - 5分鐘K線只能抓到最近約60天，不是完整2年歷史
// - 資料在美股盤中通常有15-20分鐘延遲，不是真即時
//
// 【2027-01修正：range=5d 回傳空資料】
// 2026年底起，Yahoo對 range=5d（以及 range=1d）回傳沒有任何K棒，但 range=1mo 正常，
// 資料到12/31收盤都完整。App原本固定用5d，結果連續幾天整個畫面顯示「資料太舊」。
// 這裡改成：指定的range抓不到K棒時，自動改抓1個月，再只保留最近N天回傳
// （不直接整包回傳，1個月的5分K約6000根，太大）。如果連1個月都是空的，就明確回報錯誤，
// 不再默默回傳空陣列讓畫面誤判成「資料太舊」。

const YAHOO_BASE = "https://query1.finance.yahoo.com/v8/finance/chart";
const UA =
  // Yahoo的非官方端點對沒有瀏覽器UA的請求比較容易擋，補一個常見UA字串降低被擋機率
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36";

interface Candle {
  time: number;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

class YahooHttpError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

async function fetchCandles(symbol: string, interval: string, range: string): Promise<Candle[]> {
  const url = `${YAHOO_BASE}/${encodeURIComponent(symbol)}?interval=${interval}&range=${range}`;
  const res = await fetch(url, { headers: { "User-Agent": UA }, cache: "no-store" });
  if (!res.ok) throw new YahooHttpError(502, `Yahoo回應 HTTP ${res.status}`);

  const data = await res.json();
  const result = data?.chart?.result?.[0];
  if (!result) {
    const errMsg = data?.chart?.error?.description ?? "Yahoo沒有回傳資料（可能是代號錯誤或該時段沒有交易）";
    throw new YahooHttpError(404, errMsg);
  }

  const timestamps: number[] = result.timestamp ?? [];
  const quote = result.indicators?.quote?.[0] ?? {};
  const opens: (number | null)[] = quote.open ?? [];
  const highs: (number | null)[] = quote.high ?? [];
  const lows: (number | null)[] = quote.low ?? [];
  const closes: (number | null)[] = quote.close ?? [];
  const volumes: (number | null)[] = quote.volume ?? [];

  // Yahoo在無成交/盤前盤後空檔常會回傳null，這幾根要濾掉，不能當作0處理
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

  // 實測發現：Yahoo有時會多塞一根「當下報價快照」，開高低收四個數字完全一樣、
  // 時間沒有對齊5分鐘格線（例如 11:21:31 而不是 11:20:00）——這不是一根真正走完的
  // K棒，是即時報價被包裝成K棒的樣子。這裡只保留真正對齊5分鐘格線的K棒，避免
  // 這種假K棒混進回踩引擎的判斷邏輯裡。只在 interval=5m 時套用這個過濾。
  if (interval === "5m") {
    candles = candles.filter((c) => c.time % 300 === 0);
  }
  return candles;
}

// "5d" → 5天。只支援 Nd 格式，其他格式（例如 1mo）不截取。
function rangeToSeconds(range: string): number | null {
  const m = /^(\d+)d$/.exec(range);
  return m ? Number(m[1]) * 86400 : null;
}

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const symbol = searchParams.get("symbol") ?? "NQ=F";
  const interval = searchParams.get("interval") ?? "5m";
  const range = searchParams.get("range") ?? "5d";

  try {
    let candles = await fetchCandles(symbol, interval, range).catch((err) => {
      // 指定range出錯（不是空資料）時，不吞掉，直接往外丟
      if (range === "1mo") throw err;
      return [] as Candle[];
    });

    if (candles.length === 0 && range !== "1mo") {
      const all = await fetchCandles(symbol, interval, "1mo");
      // 多留2天緩衝（週末、假日期間K棒稀疏，5個日曆天不夠5個交易日）
      const keep = (rangeToSeconds(range) ?? 0) + 2 * 86400;
      candles = keep > 2 * 86400 && all.length > 0 ? all.filter((c) => c.time >= all[all.length - 1].time - keep) : all;
    }

    if (candles.length === 0) {
      return NextResponse.json({ error: "Yahoo沒有回傳任何K線（指定範圍與1個月範圍都是空的）" }, { status: 502 });
    }
    return NextResponse.json({ candles });
  } catch (err) {
    const status = err instanceof YahooHttpError ? err.status : 500;
    return NextResponse.json({ error: (err as Error).message }, { status });
  }
}
