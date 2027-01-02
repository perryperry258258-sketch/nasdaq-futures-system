import { getETInfo } from "./etTime";
import { processPaperH1aCatchUp } from "./paperH1aEngine";
import { fetchPaperH1aCandles } from "./paperH1aMarketData";
import { loadPaperH1aStore, savePaperH1aStore } from "./paperH1aStore";
import { PAPER_H1A_HEALTH_STALE_SEC, PaperH1aState, emptyPaperH1aState } from "./paperH1aTypes";

export interface PaperH1aRunResult {
  ok: boolean;
  processedDays: number;
  lastProcessedDate: string | null;
  equityMnq: number;
  equityNq: number;
  openPosition: boolean;
  closedTrades: number;
  skippedDays: number;
  dataSource: string | null;
  startDate: string;
  error?: string;
}

function etDateNow(now = new Date()): string {
  const et = getETInfo(Math.floor(now.getTime() / 1000));
  return `${et.year}-${String(et.month).padStart(2, "0")}-${String(et.day).padStart(2, "0")}`;
}

export async function runPaperH1aJob(): Promise<PaperH1aRunResult> {
  const now = new Date();
  const nowIso = now.toISOString();
  const nowSec = Math.floor(now.getTime() / 1000);
  let snapshot = await loadPaperH1aStore();
  try {
    const { candles, source } = await fetchPaperH1aCandles(nowSec);
    const isFirstRun = !snapshot.state.lastRunAt && snapshot.journal.length === 0;
    const startDate = isFirstRun ? etDateNow(now) : snapshot.state.startDate;
    const baseState = isFirstRun ? emptyPaperH1aState(nowIso, startDate) : snapshot.state;
    if (!baseState.startDate) baseState.startDate = startDate;

    const { state, journal, processedDays } = processPaperH1aCatchUp({
      state: baseState,
      journal: snapshot.journal,
      candles,
      nowIso,
      nowSec,
      startDate: baseState.startDate,
    });
    state.lastRunAt = nowIso;
    state.lastRunOk = true;
    state.lastError = null;
    state.dataSource = source;
    journal.push({
      id: `run:${nowIso}`,
      type: "run",
      recordedAt: nowIso,
      date: etDateNow(now),
      inputs: {},
      detail: { processedDays, dataSource: source, ok: true, startDate: state.startDate },
    });
    await savePaperH1aStore(snapshot, state, journal);
    return summarize(state, processedDays);
  } catch (err) {
    const message = (err as Error).message;
    try {
      snapshot = await loadPaperH1aStore();
      const state = snapshot.state;
      state.lastRunAt = nowIso;
      state.lastRunOk = false;
      state.lastError = message;
      const journal = snapshot.journal;
      journal.push({
        id: `run:${nowIso}:error`,
        type: "warn",
        recordedAt: nowIso,
        date: etDateNow(now),
        inputs: {},
        detail: { error: message },
      });
      await savePaperH1aStore(snapshot, state, journal);
    } catch {
      // 連錯誤狀態都寫不進去時，把原始錯誤往外丟
    }
    return {
      ok: false,
      processedDays: 0,
      lastProcessedDate: snapshot.state.lastProcessedDate,
      equityMnq: snapshot.state.cashMnq,
      equityNq: snapshot.state.cashNq,
      openPosition: Boolean(snapshot.state.openPosition),
      closedTrades: snapshot.state.closedTrades.length,
      skippedDays: snapshot.state.skippedDays.length,
      dataSource: snapshot.state.dataSource,
      startDate: snapshot.state.startDate,
      error: message,
    };
  }
}

function summarize(state: PaperH1aState, processedDays: number): PaperH1aRunResult {
  return {
    ok: true,
    processedDays,
    lastProcessedDate: state.lastProcessedDate,
    equityMnq: state.cashMnq,
    equityNq: state.cashNq,
    openPosition: Boolean(state.openPosition),
    closedTrades: state.closedTrades.length,
    skippedDays: state.skippedDays.length,
    dataSource: state.dataSource,
    startDate: state.startDate,
  };
}

export function paperH1aHealth(
  state: PaperH1aState,
  nowMs = Date.now()
): {
  stale: boolean;
  ageSec: number | null;
  lastRunAt: string | null;
} {
  if (!state.lastRunAt) return { stale: true, ageSec: null, lastRunAt: null };
  const ageSec = Math.max(0, Math.floor((nowMs - Date.parse(state.lastRunAt)) / 1000));
  const et = getETInfo(Math.floor(nowMs / 1000));
  const weekend = et.weekday === "Sat" || et.weekday === "Sun";
  const limit = weekend ? 80 * 3600 : PAPER_H1A_HEALTH_STALE_SEC;
  return { stale: !state.lastRunOk || ageSec > limit, ageSec, lastRunAt: state.lastRunAt };
}
