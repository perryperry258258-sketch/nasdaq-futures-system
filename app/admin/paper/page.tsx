"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import type { PaperH1aState } from "@/lib/paperH1aTypes";

function fmtTime(sec: number | null | undefined): string {
  if (!sec) return "—";
  return new Date(sec * 1000).toLocaleString("zh-TW", { hour12: false, timeZone: "America/New_York" }) + " ET";
}

function EquitySpark({ points }: { points: { equityMnq: number }[] }) {
  if (points.length < 2) {
    return <div className="text-xs text-subtext py-4 text-center">權益曲線資料還不夠</div>;
  }
  const w = 320;
  const h = 110;
  const pad = 6;
  const ys = points.map((p) => p.equityMnq);
  const max = Math.max(...ys);
  const min = Math.min(...ys);
  const range = max - min || 1;
  const d = points
    .map((p, i) => {
      const x = pad + (i / (points.length - 1)) * (w - pad * 2);
      const y = h - pad - ((p.equityMnq - min) / range) * (h - pad * 2);
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(" ");
  const up = points[points.length - 1].equityMnq >= points[0].equityMnq;
  return (
    <svg viewBox={`0 0 ${w} ${h}`} className="w-full" style={{ height: 110 }} preserveAspectRatio="none">
      <polyline points={d} fill="none" stroke={up ? "#3ECF8E" : "#F2495C"} strokeWidth={2} />
    </svg>
  );
}

export default function AdminPaperH1aPage() {
  const [state, setState] = useState<PaperH1aState | null>(null);
  const [health, setHealth] = useState<{ stale: boolean; ageSec: number | null; lastRunAt: string | null } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [warning, setWarning] = useState<string | null>(null);

  useEffect(() => {
    (async () => {
      try {
        const res = await fetch("/api/admin/paper-h1a");
        if (res.status === 401) {
          window.location.href = "/admin";
          return;
        }
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
        setState(data.state);
        setHealth(data.health);
        setWarning(data.warning ?? null);
      } catch (err) {
        setError((err as Error).message);
      }
    })();
  }, []);

  if (error) {
    return (
      <main className="max-w-md mx-auto px-4 pt-10">
        <div className="text-sm text-bear">{error}</div>
        <Link href="/admin" className="text-xs text-info mt-3 inline-block">
          回後台
        </Link>
      </main>
    );
  }

  if (!state || !health) {
    return <main className="max-w-md mx-auto px-4 pt-24 text-center text-sm text-subtext">讀取紙上交易狀態中…</main>;
  }

  const pnlMnq = state.cashMnq - state.startEquity;
  const pnlNq = state.cashNq - state.startEquity;

  return (
    <main className="max-w-md mx-auto px-4 pt-8 pb-10">
      <div className="flex items-center justify-between mb-3">
        <h1 className="text-xl font-display font-bold tracking-tight">H1a 紙上交易</h1>
        <Link href="/admin" className="text-xs text-info">
          回後台
        </Link>
      </div>
      <p className="text-[11px] text-subtext leading-relaxed mb-3">
        這是伺服器端的前瞻紙上測試：NQ 5 分K、15 分鐘開盤區間突破、日線 EMA20 順勢。帳戶以 1 口 MNQ 計算，起始
        $5,000。不會連接券商，也不會送出真實訂單。
      </p>

      <div className={`rounded-xl border p-3 mb-3 ${health.stale ? "border-warn/50 bg-warn/10" : "border-border bg-panel"}`}>
        <div className="text-xs font-semibold mb-1">排程健康</div>
        <div className="text-xs text-subtext">上次執行：{health.lastRunAt ?? "尚未執行"}</div>
        <div className="text-xs text-subtext">上次完整處理日：{state.lastProcessedDate ?? "—"}</div>
        <div className="text-xs text-subtext">資料來源：{state.dataSource ?? "—"}</div>
        <div className="text-xs text-subtext">前瞻起始日：{state.startDate}</div>
        {health.stale && <div className="text-xs text-warn mt-1">警告：排程可能延遲或上次執行失敗，請檢查 GitHub Actions。</div>}
        {state.lastError && <div className="text-xs text-bear mt-1">上次錯誤：{state.lastError}</div>}
        {warning && <div className="text-xs text-warn mt-1">{warning}</div>}
      </div>

      <div className="rounded-xl bg-panel border border-border p-3 mb-3">
        <div className="grid grid-cols-3 gap-2 text-center text-xs">
          <div>
            <div className="text-subtext">MNQ 權益</div>
            <div className="font-semibold numeric-safe">{state.cashMnq.toFixed(2)}</div>
          </div>
          <div>
            <div className="text-subtext">MNQ 損益</div>
            <div className={`font-semibold numeric-safe ${pnlMnq >= 0 ? "text-bull" : "text-bear"}`}>
              {pnlMnq >= 0 ? "+" : ""}
              {pnlMnq.toFixed(2)}
            </div>
          </div>
          <div>
            <div className="text-subtext">NQ 等效損益</div>
            <div className={`font-semibold numeric-safe ${pnlNq >= 0 ? "text-bull" : "text-bear"}`}>
              {pnlNq >= 0 ? "+" : ""}
              {pnlNq.toFixed(2)}
            </div>
          </div>
        </div>
        <EquitySpark points={state.equityCurve} />
      </div>

      <section className="mb-4">
        <div className="text-sm font-semibold mb-2">持倉中</div>
        {!state.openPosition && <div className="text-xs text-subtext">目前沒有持倉</div>}
        {state.openPosition && (
          <div className="rounded-xl bg-panel2 p-3 text-xs">
            <div className="font-semibold">
              {state.openPosition.date} {state.openPosition.direction === "LONG" ? "多" : "空"}
            </div>
            <div className="text-subtext">
              開盤區間 {state.openPosition.orLow} – {state.openPosition.orHigh}
            </div>
            <div className="text-subtext">
              進場 {fmtTime(state.openPosition.entryBarTime)} @ {state.openPosition.rawEntry} ／ 停損 {state.openPosition.stop}
            </div>
            <div className="text-subtext">
              EMA20 {state.openPosition.ema20.toFixed(2)} ／ 前日收盤 {state.openPosition.priorClose}
            </div>
          </div>
        )}
      </section>

      <section>
        <div className="text-sm font-semibold mb-2">已平倉（{state.closedTrades.length}）</div>
        {state.closedTrades.length === 0 && <div className="text-xs text-subtext">還沒有完成的交易</div>}
        <div className="space-y-2">
          {[...state.closedTrades].reverse().map((t) => (
            <div key={t.id} className="rounded-xl bg-panel2 p-3 text-xs">
              <div className="flex justify-between">
                <span className="font-semibold">
                  {t.date} {t.direction === "LONG" ? "多" : "空"} {t.exitReason}
                </span>
                <span className={t.pnlMnq >= 0 ? "text-bull" : "text-bear"}>{t.pnlMnq.toFixed(2)}</span>
              </div>
              <div className="text-subtext">
                區間 {t.orLow}–{t.orHigh} ／ EMA20 {t.ema20.toFixed(2)} ／ 前收 {t.priorClose}
              </div>
              <div className="text-subtext">
                進場 {fmtTime(t.entryBarTime)} @ {t.rawEntry} ／ 停損 {t.stop}
              </div>
              <div className="text-subtext">
                出場 {fmtTime(t.exitBarTime)} @ {t.rawExit} ／ NQ等效 {t.pnlNq.toFixed(2)}
              </div>
            </div>
          ))}
        </div>
      </section>
    </main>
  );
}
