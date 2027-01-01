"use client";

import { useEffect, useState } from "react";
import type { LiveSignal } from "@/lib/retestEngine";

// 首頁最上面的一行白話指令：現在該做什麼。純顯示層，不改交易判斷。
//
// 「訊號撤回」偵測：只靠這支手機瀏覽器自己的記憶——記住「這個交易日曾經出現過回踩確認」，
// 之後同一個交易日重算又變成沒有回踩，就提示撤回。換瀏覽器或清除資料就不會有這個記憶。
// 撤回的可能原因是資料源更新了最近的K棒，這是推測，不是已證實。

const SEEN_KEY = "nq_seen_retest_v1";

interface Seen {
  refTime: number;
  retestTime: number;
}

function readSeen(): Seen | null {
  try {
    const raw = localStorage.getItem(SEEN_KEY);
    return raw ? (JSON.parse(raw) as Seen) : null;
  } catch {
    return null;
  }
}

type Tone = "info" | "bull" | "bear" | "warn" | "muted";

const TONE_CLASS: Record<Tone, string> = {
  info: "border-info/40 bg-info/10",
  bull: "border-bull/40 bg-bull/10",
  bear: "border-bear/40 bg-bear/10",
  warn: "border-warn/40 bg-warn/10",
  muted: "border-border bg-panel",
};

export default function NextAction({ signal }: { signal: LiveSignal }) {
  const [seen, setSeen] = useState<Seen | null>(null);

  useEffect(() => {
    if (signal.refTime && signal.retestTime) {
      const s = { refTime: signal.refTime, retestTime: signal.retestTime };
      try {
        localStorage.setItem(SEEN_KEY, JSON.stringify(s));
      } catch {
        /* ignore */
      }
      setSeen(s);
    } else {
      setSeen(readSeen());
    }
  }, [signal.refTime, signal.retestTime]);

  const dirText = signal.direction === "LONG" ? "做多" : signal.direction === "SHORT" ? "做空" : "";
  const entry = signal.entryPrice != null ? signal.entryPrice.toFixed(2) : "—";
  const withdrawn = !!seen && !!signal.refTime && seen.refTime === signal.refTime && !signal.retestTime;

  let tone: Tone = "muted";
  let title = "";
  let detail = "";

  switch (signal.state) {
    case "DATA_STALE":
      tone = "warn";
      title = "資料太舊，先別下單";
      detail =
        signal.dataAgeMinutes != null
          ? `最新一根K棒是 ${Math.round(signal.dataAgeMinutes)} 分鐘前的（超過35分鐘就暫停判斷）。請等資料更新，或對照你券商的即時價格。`
          : "抓不到K棒資料。請稍後再按右上角更新，或對照你券商的即時價格。";
      break;
    case "NO_SESSION_TODAY":
      title = signal.closedReason ? `今天${signal.closedReason}，不用看盤` : "今天沒有交易，不用看盤";
      break;
    case "BEFORE_WINDOW":
    case "SETUP":
      title = "還在觀察窗口，等它結束";
      detail = "窗口結束後會出現基準高低點。";
      break;
    case "WATCHING":
      tone = "info";
      title = "等突破";
      detail =
        signal.refHigh != null && signal.refLow != null
          ? `5分K收盤高於 ${signal.refHigh.toFixed(2)} 做多，低於 ${signal.refLow.toFixed(2)} 做空。`
          : "";
      break;
    case "WAIT_RETEST":
      tone = "info";
      title = `已突破（${dirText}），等回踩`;
      detail = `可以先掛限價單 ${entry}。價格必須嚴格穿越才算成交；沒穿越就不成交，不追單。`;
      break;
    case "RETEST_CONFIRMED":
      tone = "bull";
      title = `${dirText}：限價單已成交 ${entry}`;
      detail = `止損 ${signal.stopLoss?.toFixed(2) ?? "—"}，止盈 ${signal.takeProfit?.toFixed(2) ?? "—"}。成交條件是已收盤K棒嚴格穿越 ${entry}。`;
      break;
    case "TP_HIT":
      tone = "bull";
      title = "已碰到止盈，今天不用再做";
      break;
    case "SL_HIT":
      tone = "bear";
      title = "已碰到止損，今天不用再做";
      break;
    case "EXPIRED":
      if (signal.retestTime) {
        title = "時間到，這筆已出場";
        detail = "看下面的出場價與輸贏點數。";
      } else if (withdrawn) {
        tone = "warn";
        title = "訊號撤回";
        detail = "先前出現過回踩訊號，資料更新後回踩不成立了。還沒成交的限價單請取消；已經成交的，用你自己的成交價和券商即時價格判斷。";
      } else {
        title = "這次沒有進場機會，今天不用做";
      }
      break;
  }

  return (
    <div className={`rounded-2xl border p-4 mb-3 ${TONE_CLASS[tone]}`}>
      <div className="text-base font-semibold leading-snug">{title}</div>
      {detail && <div className="text-xs text-subtext mt-1.5 leading-relaxed">{detail}</div>}
    </div>
  );
}
