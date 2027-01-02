import { Candle } from "./yahooFutures";
import { getETInfo } from "./etTime";
import { isUsMarketHoliday } from "./usMarketHolidays";
import { stopFillPrice, stopHit } from "./fillEngine";
import {
  MNQ_COMMISSION_SIDE,
  MNQ_POINT_VALUE,
  NQ_COMMISSION_SIDE,
  NQ_POINT_VALUE,
  PAPER_H1A_EOD_HM,
  PAPER_H1A_MIN_RISK_POINTS,
  PAPER_H1A_MIN_RTH_BARS,
  PAPER_H1A_OR_END_HM,
  PAPER_H1A_SIGNAL_END_HM,
  PAPER_H1A_TICK,
  PaperH1aBar,
  PaperH1aDirection,
  PaperH1aJournalRecord,
  PaperH1aOpenPosition,
  PaperH1aSkip,
  PaperH1aState,
  PaperH1aTrade,
  emptyPaperH1aState,
} from "./paperH1aTypes";

const EMA20_K = 2 / 21;
const WEEKDAYS = new Set(["Mon", "Tue", "Wed", "Thu", "Fri"]);

export interface H1aDayMeta {
  date: string;
  bars: PaperH1aBar[];
  complete: boolean;
  prevEma20: number | null;
  prevAdjClose: number | null;
  prevRawClose: number | null;
  atr14: number | null;
  trend20: 1 | -1 | 0;
}

export interface H1aDataset {
  bars: PaperH1aBar[];
  validDates: string[];
  daily: Record<string, H1aDayMeta>;
}

export interface H1aDayDecision {
  date: string;
  complete: boolean;
  skip?: PaperH1aSkip;
  open?: PaperH1aOpenPosition;
  trade?: PaperH1aTrade;
}

function dirNum(direction: PaperH1aDirection): 1 | -1 {
  return direction === "LONG" ? 1 : -1;
}

function etDateKey(year: number, month: number, day: number): string {
  return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

function detectRoll(prev: PaperH1aBar | undefined, bar: Candle, ts: number): boolean {
  if (!prev) return false;
  const dt = new Date(ts * 1000);
  const gap = bar.open - prev.close;
  const utcMonth = dt.getUTCMonth() + 1;
  const utcDay = dt.getUTCDate();
  if (
    dt.getUTCHours() === 0 &&
    dt.getUTCMinutes() === 0 &&
    (utcMonth === 3 || utcMonth === 6 || utcMonth === 9 || utcMonth === 12) &&
    utcDay >= 8 &&
    utcDay <= 22 &&
    Math.abs(gap) >= 20
  ) {
    return true;
  }
  return ts - prev.time === 300 && Math.abs(gap) >= 80;
}

export function buildH1aDataset(candles: Candle[], nowSec = Math.floor(Date.now() / 1000)): H1aDataset {
  const bars: PaperH1aBar[] = [];
  let cumRoll = 0;
  for (const raw of candles) {
    if (raw.time + 300 > nowSec) continue;
    const et = getETInfo(raw.time);
    const prev = bars[bars.length - 1];
    const isRoll = detectRoll(prev, raw, raw.time);
    if (isRoll && prev) cumRoll += raw.open - prev.close;
    bars.push({
      ...raw,
      etDate: etDateKey(et.year, et.month, et.day),
      etHm: et.hour * 100 + et.minute,
      etWeekday: et.weekday,
      adjOpen: raw.open - cumRoll,
      adjHigh: raw.high - cumRoll,
      adjLow: raw.low - cumRoll,
      adjClose: raw.close - cumRoll,
      isRoll,
    });
  }

  const rthByDate = new Map<string, PaperH1aBar[]>();
  for (const bar of bars) {
    const [y, m, d] = bar.etDate.split("-").map(Number);
    if (!WEEKDAYS.has(bar.etWeekday)) continue;
    if (isUsMarketHoliday(y, m, d)) continue;
    if (bar.etHm < 930 || bar.etHm > PAPER_H1A_EOD_HM) continue;
    const list = rthByDate.get(bar.etDate) ?? [];
    list.push(bar);
    rthByDate.set(bar.etDate, list);
  }

  const lastDataDate = bars.length ? bars[bars.length - 1].etDate : "";
  const candidateDates = [...rthByDate.keys()].sort();
  const validDates: string[] = [];
  for (const date of candidateDates) {
    const dbars = rthByDate.get(date)!;
    if (dbars[0]?.etHm !== 930) continue;
    const lastHm = dbars[dbars.length - 1].etHm;
    const laterDayExists = lastDataDate > date;
    const complete = lastHm >= PAPER_H1A_EOD_HM || laterDayExists;
    if (complete && dbars.length < PAPER_H1A_MIN_RTH_BARS) continue;
    if (!complete && dbars.length < 3) continue;
    validDates.push(date);
  }

  const daily: Record<string, H1aDayMeta> = {};
  let ema20: number | null = null;
  let prevAdjClose: number | null = null;
  let prevRawClose: number | null = null;
  const trHist: number[] = [];

  for (const date of validDates) {
    const dbars = rthByDate.get(date)!;
    const lastHm = dbars[dbars.length - 1].etHm;
    const laterDayExists = lastDataDate > date;
    const complete = lastHm >= PAPER_H1A_EOD_HM || laterDayExists;
    const atr14 = trHist.length >= 14 ? trHist.slice(-14).reduce((a, b) => a + b, 0) / 14 : null;
    const trend20: 1 | -1 | 0 =
      prevAdjClose != null && ema20 != null ? (prevAdjClose > ema20 ? 1 : prevAdjClose < ema20 ? -1 : 0) : 0;

    daily[date] = {
      date,
      bars: dbars,
      complete,
      prevEma20: ema20,
      prevAdjClose,
      prevRawClose,
      atr14,
      trend20,
    };

    if (!complete) continue;

    const dHigh = Math.max(...dbars.map((b) => b.adjHigh));
    const dLow = Math.min(...dbars.map((b) => b.adjLow));
    const dClose = dbars[dbars.length - 1].adjClose;
    const tr =
      prevAdjClose == null
        ? dHigh - dLow
        : Math.max(dHigh - dLow, Math.abs(dHigh - prevAdjClose), Math.abs(dLow - prevAdjClose));
    trHist.push(tr);
    ema20 = ema20 == null ? dClose : dClose * EMA20_K + ema20 * (1 - EMA20_K);
    prevAdjClose = dClose;
    prevRawClose = dbars[dbars.length - 1].close;
  }

  return { bars, validDates, daily };
}

export function tradePnl(
  direction: PaperH1aDirection,
  rawEntry: number,
  rawExit: number,
  pointValue: number,
  commissionSide: number,
  tick = PAPER_H1A_TICK
): { pnl: number; entryPrice: number; exitPrice: number; commission: number; slippagePoints: number } {
  const d = dirNum(direction);
  const entryPrice = rawEntry + d * tick;
  const exitPrice = rawExit - d * tick;
  const grossPts = (exitPrice - entryPrice) * d;
  const commission = 2 * commissionSide;
  return {
    pnl: grossPts * pointValue - commission,
    entryPrice,
    exitPrice,
    commission,
    slippagePoints: 2 * tick,
  };
}

function makeTrade(
  pos: PaperH1aOpenPosition,
  exitBarTime: number,
  rawExit: number,
  exitReason: PaperH1aTrade["exitReason"]
): PaperH1aTrade {
  const mnq = tradePnl(pos.direction, pos.rawEntry, rawExit, MNQ_POINT_VALUE, MNQ_COMMISSION_SIDE);
  const nq = tradePnl(pos.direction, pos.rawEntry, rawExit, NQ_POINT_VALUE, NQ_COMMISSION_SIDE);
  return {
    id: `H1a:${pos.date}`,
    date: pos.date,
    direction: pos.direction,
    orHigh: pos.orHigh,
    orLow: pos.orLow,
    ema20: pos.ema20,
    priorClose: pos.priorClose,
    priorCloseAdj: pos.priorCloseAdj,
    trend: pos.trend,
    signalBarTime: pos.signalBarTime,
    signalBarClose: pos.signalBarClose,
    entryBarTime: pos.entryBarTime,
    rawEntry: pos.rawEntry,
    entryPriceMnq: mnq.entryPrice,
    stop: pos.stop,
    exitBarTime,
    rawExit,
    exitPriceMnq: mnq.exitPrice,
    exitReason,
    pnlMnq: round2(mnq.pnl),
    pnlNq: round2(nq.pnl),
    commissionMnq: mnq.commission,
    commissionNq: nq.commission,
    slippagePoints: mnq.slippagePoints,
  };
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function skip(date: string, reason: string, extra: Partial<PaperH1aSkip> = {}): H1aDayDecision {
  return { date, complete: true, skip: { date, reason, ...extra } };
}

export function evaluateH1aDay(meta: H1aDayMeta): H1aDayDecision {
  const { date, bars, complete } = meta;
  const extras = {
    ema20: meta.prevEma20,
    priorClose: meta.prevRawClose,
    priorCloseAdj: meta.prevAdjClose,
    trend: meta.trend20,
  };

  if (meta.atr14 == null || meta.atr14 <= 0) {
    return complete ? skip(date, "atr_not_ready", extras) : { date, complete };
  }
  if (meta.trend20 === 0 || meta.prevEma20 == null || meta.prevRawClose == null || meta.prevAdjClose == null) {
    return complete ? skip(date, "trend_flat_or_unready", extras) : { date, complete };
  }

  const orBars = bars.filter((b) => b.etHm >= 930 && b.etHm <= PAPER_H1A_OR_END_HM);
  if (orBars.length < 3) {
    return complete ? skip(date, "opening_range_incomplete", extras) : { date, complete };
  }
  const orHigh = Math.max(...orBars.map((b) => b.high));
  const orLow = Math.min(...orBars.map((b) => b.low));
  if (orHigh <= orLow) {
    return complete ? skip(date, "opening_range_invalid", { ...extras, orHigh, orLow }) : { date, complete };
  }

  let signalIdx = -1;
  let direction: PaperH1aDirection | null = null;
  for (let idx = 0; idx < bars.length; idx++) {
    const bar = bars[idx];
    if (bar.etHm <= PAPER_H1A_OR_END_HM) continue;
    if (bar.etHm > PAPER_H1A_SIGNAL_END_HM) break;
    if (bar.close > orHigh && meta.trend20 === 1) {
      signalIdx = idx;
      direction = "LONG";
      break;
    }
    if (bar.close < orLow && meta.trend20 === -1) {
      signalIdx = idx;
      direction = "SHORT";
      break;
    }
  }

  if (signalIdx < 0 || !direction) {
    return complete ? skip(date, "no_breakout", { ...extras, orHigh, orLow }) : { date, complete };
  }
  if (signalIdx + 1 >= bars.length) {
    return { date, complete };
  }

  const signalBar = bars[signalIdx];
  const entryBar = bars[signalIdx + 1];
  const rawEntry = entryBar.open;
  const stop = direction === "LONG" ? orLow : orHigh;
  const risk = Math.abs(rawEntry - stop);
  if (risk <= PAPER_H1A_MIN_RISK_POINTS) {
    return skip(date, "risk_too_small", { ...extras, orHigh, orLow });
  }

  const pos: PaperH1aOpenPosition = {
    date,
    direction,
    orHigh,
    orLow,
    ema20: meta.prevEma20,
    priorClose: meta.prevRawClose,
    priorCloseAdj: meta.prevAdjClose,
    trend: meta.trend20,
    signalBarTime: signalBar.time,
    signalBarClose: signalBar.close,
    entryBarTime: entryBar.time,
    rawEntry,
    stop,
  };

  const fillDir = direction === "LONG" ? "LONG" : "SHORT";
  for (let j = signalIdx + 1; j < bars.length; j++) {
    const bar = bars[j];
    if (stopHit(fillDir, bar, stop)) {
      const rawExit = stopFillPrice(fillDir, bar, stop);
      return { date, complete: true, trade: makeTrade(pos, bar.time, rawExit, "SL") };
    }
  }

  if (!complete) {
    return { date, complete: false, open: pos };
  }

  const last = bars[bars.length - 1];
  return { date, complete: true, trade: makeTrade(pos, last.time, last.close, "EOD") };
}

function appendJournal(
  journal: PaperH1aJournalRecord[],
  seen: Set<string>,
  record: PaperH1aJournalRecord
): void {
  if (seen.has(record.id)) return;
  seen.add(record.id);
  journal.push(record);
}

function applyClosedTrade(state: PaperH1aState, trade: PaperH1aTrade): void {
  if (state.closedTrades.some((t) => t.id === trade.id)) return;
  state.closedTrades.push(trade);
  state.cashMnq = round2(state.cashMnq + trade.pnlMnq);
  state.cashNq = round2(state.cashNq + trade.pnlNq);
  state.openPosition = null;
}

export function processPaperH1aCatchUp(args: {
  state?: PaperH1aState;
  journal?: PaperH1aJournalRecord[];
  candles: Candle[];
  nowIso?: string;
  nowSec?: number;
  startDate?: string;
}): { state: PaperH1aState; journal: PaperH1aJournalRecord[]; processedDays: number; decisions: H1aDayDecision[] } {
  const nowIso = args.nowIso ?? new Date().toISOString();
  const nowSec = args.nowSec ?? Math.floor(Date.parse(nowIso) / 1000);
  const etNow = getETInfo(nowSec);
  const today = etDateKey(etNow.year, etNow.month, etNow.day);
  const state = args.state ?? emptyPaperH1aState(nowIso, args.startDate ?? today);
  if (args.startDate && !args.state) state.startDate = args.startDate;
  const journal = args.journal ?? [];
  const seen = new Set(journal.map((r) => r.id));
  const ds = buildH1aDataset(args.candles, nowSec);
  const processed = new Set(state.processedDates);
  const decisions: H1aDayDecision[] = [];
  let processedDays = 0;

  state.openPosition = null;

  for (const date of ds.validDates) {
    if (date < state.startDate) continue;
    const meta = ds.daily[date];
    if (!meta) continue;
    if (processed.has(date) && meta.complete) continue;

    const decision = evaluateH1aDay(meta);
    decisions.push(decision);

    if (decision.trade) {
      applyClosedTrade(state, decision.trade);
      appendJournal(journal, seen, {
        id: `exit:${date}`,
        type: "exit",
        recordedAt: nowIso,
        date,
        inputs: {
          orHigh: decision.trade.orHigh,
          orLow: decision.trade.orLow,
          ema20: decision.trade.ema20,
          priorClose: decision.trade.priorClose,
          priorCloseAdj: decision.trade.priorCloseAdj,
          signalBarTime: decision.trade.signalBarTime,
          signalBarClose: decision.trade.signalBarClose,
          entryBarTime: decision.trade.entryBarTime,
          rawEntry: decision.trade.rawEntry,
          stop: decision.trade.stop,
        },
        detail: { ...decision.trade },
      });
    } else if (decision.open) {
      state.openPosition = decision.open;
      appendJournal(journal, seen, {
        id: `fill:${date}`,
        type: "fill",
        recordedAt: nowIso,
        date,
        inputs: {
          orHigh: decision.open.orHigh,
          orLow: decision.open.orLow,
          ema20: decision.open.ema20,
          priorClose: decision.open.priorClose,
          priorCloseAdj: decision.open.priorCloseAdj,
        },
        detail: { ...decision.open },
      });
    } else if (decision.skip && meta.complete) {
      if (!state.skippedDays.some((s) => s.date === date)) state.skippedDays.push(decision.skip);
      appendJournal(journal, seen, {
        id: `skip:${date}`,
        type: "skip",
        recordedAt: nowIso,
        date,
        inputs: {
          orHigh: decision.skip.orHigh ?? null,
          orLow: decision.skip.orLow ?? null,
          ema20: decision.skip.ema20 ?? null,
          priorClose: decision.skip.priorClose ?? null,
          priorCloseAdj: decision.skip.priorCloseAdj ?? null,
          trend: decision.skip.trend ?? null,
        },
        detail: { reason: decision.skip.reason },
      });
    }

    if (meta.complete && (decision.trade || decision.skip)) {
      processed.add(date);
      state.processedDates = [...processed].sort();
      state.lastProcessedDate = date;
      processedDays++;
      appendJournal(journal, seen, {
        id: `day:${date}`,
        type: "day",
        recordedAt: nowIso,
        date,
        inputs: {},
        detail: {
          traded: Boolean(decision.trade),
          skipped: decision.skip?.reason ?? null,
          cashMnq: state.cashMnq,
          cashNq: state.cashNq,
        },
      });
    }
  }

  const lastBar = ds.bars[ds.bars.length - 1];
  if (lastBar) {
    state.lastClosedBarTime = lastBar.time;
    const lastPoint = state.equityCurve[state.equityCurve.length - 1];
    if (!lastPoint || lastPoint.equityMnq !== state.cashMnq || lastPoint.date !== (state.lastProcessedDate ?? state.startDate)) {
      state.equityCurve.push({
        date: state.lastProcessedDate ?? state.startDate,
        time: lastBar.time,
        equityMnq: state.cashMnq,
        equityNq: state.cashNq,
      });
    }
    appendJournal(journal, seen, {
      id: `equity:${lastBar.time}:${state.cashMnq}`,
      type: "equity",
      recordedAt: nowIso,
      date: lastBar.etDate,
      inputs: {},
      detail: {
        equityMnq: state.cashMnq,
        equityNq: state.cashNq,
        closedTrades: state.closedTrades.length,
        open: Boolean(state.openPosition),
      },
    });
  }

  return { state, journal, processedDays, decisions };
}
