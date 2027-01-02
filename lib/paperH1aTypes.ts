import { Candle } from "./yahooFutures";

export const PAPER_H1A_START_EQUITY = 5_000;
export const PAPER_H1A_BRANCH = "paper-h1a-journal";
export const PAPER_H1A_STATE_PATH = "data/paper-h1a/state.json";
export const PAPER_H1A_JOURNAL_PATH = "data/paper-h1a/journal.json";
export const PAPER_H1A_HEALTH_STALE_SEC = 30 * 3600;
export const PAPER_H1A_OR_END_HM = 940;
export const PAPER_H1A_SIGNAL_END_HM = 1430;
export const PAPER_H1A_EOD_HM = 1555;
export const PAPER_H1A_MIN_RTH_BARS = 20;
export const PAPER_H1A_MIN_RISK_POINTS = 1.0;
export const PAPER_H1A_TICK = 0.25;

export const MNQ_POINT_VALUE = 2.0;
export const MNQ_COMMISSION_SIDE = 0.85;
export const NQ_POINT_VALUE = 20.0;
export const NQ_COMMISSION_SIDE = 2.5;

export type PaperH1aDirection = "LONG" | "SHORT";
export type PaperH1aExitReason = "SL" | "EOD";
export type PaperH1aJournalType =
  | "run"
  | "day"
  | "skip"
  | "signal"
  | "fill"
  | "exit"
  | "equity"
  | "warn";

export interface PaperH1aBar extends Candle {
  etDate: string;
  etHm: number;
  etWeekday: string;
  adjOpen: number;
  adjHigh: number;
  adjLow: number;
  adjClose: number;
  isRoll: boolean;
}

export interface PaperH1aTrade {
  id: string;
  date: string;
  direction: PaperH1aDirection;
  orHigh: number;
  orLow: number;
  ema20: number;
  priorClose: number;
  priorCloseAdj: number;
  trend: 1 | -1;
  signalBarTime: number;
  signalBarClose: number;
  entryBarTime: number;
  rawEntry: number;
  entryPriceMnq: number;
  stop: number;
  exitBarTime: number;
  rawExit: number;
  exitPriceMnq: number;
  exitReason: PaperH1aExitReason;
  pnlMnq: number;
  pnlNq: number;
  commissionMnq: number;
  commissionNq: number;
  slippagePoints: number;
}

export interface PaperH1aOpenPosition {
  date: string;
  direction: PaperH1aDirection;
  orHigh: number;
  orLow: number;
  ema20: number;
  priorClose: number;
  priorCloseAdj: number;
  trend: 1 | -1;
  signalBarTime: number;
  signalBarClose: number;
  entryBarTime: number;
  rawEntry: number;
  stop: number;
}

export interface PaperH1aSkip {
  date: string;
  reason: string;
  orHigh?: number;
  orLow?: number;
  ema20?: number | null;
  priorClose?: number | null;
  priorCloseAdj?: number | null;
  trend?: number;
}

export interface PaperH1aEquityPoint {
  date: string;
  time: number;
  equityMnq: number;
  equityNq: number;
}

export interface PaperH1aJournalRecord {
  id: string;
  type: PaperH1aJournalType;
  recordedAt: string;
  date: string;
  inputs: Record<string, unknown>;
  detail: Record<string, unknown>;
}

export interface PaperH1aState {
  version: 1;
  strategy: "H1a";
  mode: "paper";
  startEquity: number;
  cashMnq: number;
  cashNq: number;
  startedAt: string;
  startDate: string;
  lastRunAt: string | null;
  lastRunOk: boolean;
  lastError: string | null;
  lastProcessedDate: string | null;
  lastClosedBarTime: number | null;
  dataSource: string | null;
  processedDates: string[];
  openPosition: PaperH1aOpenPosition | null;
  closedTrades: PaperH1aTrade[];
  skippedDays: PaperH1aSkip[];
  equityCurve: PaperH1aEquityPoint[];
}

export function emptyPaperH1aState(nowIso = new Date().toISOString(), startDate?: string): PaperH1aState {
  const date = startDate ?? nowIso.slice(0, 10);
  return {
    version: 1,
    strategy: "H1a",
    mode: "paper",
    startEquity: PAPER_H1A_START_EQUITY,
    cashMnq: PAPER_H1A_START_EQUITY,
    cashNq: PAPER_H1A_START_EQUITY,
    startedAt: nowIso,
    startDate: date,
    lastRunAt: null,
    lastRunOk: false,
    lastError: null,
    lastProcessedDate: null,
    lastClosedBarTime: null,
    dataSource: null,
    processedDates: [],
    openPosition: null,
    closedTrades: [],
    skippedDays: [],
    equityCurve: [{ date, time: Math.floor(Date.parse(nowIso) / 1000), equityMnq: PAPER_H1A_START_EQUITY, equityNq: PAPER_H1A_START_EQUITY }],
  };
}
