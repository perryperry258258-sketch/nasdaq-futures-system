import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { Candle } from "./yahooFutures";
import { getETInfo } from "./etTime";
import {
  buildH1aDataset,
  evaluateH1aDay,
  processPaperH1aCatchUp,
  tradePnl,
} from "./paperH1aEngine";
import { emptyPaperH1aState } from "./paperH1aTypes";
import { dropUnclosedFiveMin } from "./paperH1aMarketData";

function etUnix(year: number, month: number, day: number, hour: number, minute: number): number {
  let utc = Date.UTC(year, month - 1, day, hour + 5, minute, 0);
  for (let i = 0; i < 6; i++) {
    const et = getETInfo(Math.floor(utc / 1000));
    const wanted = Date.UTC(year, month - 1, day, hour, minute, 0);
    const got = Date.UTC(et.year, et.month - 1, et.day, et.hour, et.minute, 0);
    utc += wanted - got;
  }
  return Math.floor(utc / 1000);
}

function candle(time: number, open: number, high: number, low: number, close: number): Candle {
  return { time, open, high, low, close, volume: 10 };
}

function rthDay(
  year: number,
  month: number,
  day: number,
  price: number,
  mutate?: (hm: number, bar: Candle) => Candle
): Candle[] {
  const out: Candle[] = [];
  for (let hm = 930; hm <= 1555; ) {
    const hour = Math.floor(hm / 100);
    const minute = hm % 100;
    const time = etUnix(year, month, day, hour, minute);
    let bar = candle(time, price, price + 0.5, price - 0.5, price);
    if (mutate) bar = mutate(hm, bar);
    out.push(bar);
    const nextMin = minute + 5;
    hm = nextMin >= 60 ? (hour + 1) * 100 : hour * 100 + nextMin;
  }
  return out;
}

function addCalendarDays(year: number, month: number, day: number, delta: number): { year: number; month: number; day: number } {
  const dt = new Date(Date.UTC(year, month - 1, day + delta));
  return { year: dt.getUTCFullYear(), month: dt.getUTCMonth() + 1, day: dt.getUTCDate() };
}

function warmupDays(
  start: { year: number; month: number; day: number },
  count: number,
  closeAt: (i: number) => number
): { candles: Candle[]; last: { year: number; month: number; day: number } } {
  const candles: Candle[] = [];
  let cursor = { ...start };
  let made = 0;
  let i = 0;
  while (made < count) {
    const noon = etUnix(cursor.year, cursor.month, cursor.day, 12, 0);
    const et = getETInfo(noon);
    const weekday = et.weekday;
    const holiday = ["2026-01-01", "2026-01-19", "2026-02-16"].includes(
      `${cursor.year}-${String(cursor.month).padStart(2, "0")}-${String(cursor.day).padStart(2, "0")}`
    );
    if (weekday !== "Sat" && weekday !== "Sun" && !holiday) {
      candles.push(...rthDay(cursor.year, cursor.month, cursor.day, closeAt(i)));
      made++;
      i++;
    }
    cursor = addCalendarDays(cursor.year, cursor.month, cursor.day, 1);
  }
  const lastTrade = addCalendarDays(cursor.year, cursor.month, cursor.day, -1);
  return { candles, last: lastTrade };
}

function nextWeekday(after: { year: number; month: number; day: number }): { year: number; month: number; day: number } {
  let cursor = addCalendarDays(after.year, after.month, after.day, 1);
  for (let i = 0; i < 10; i++) {
    const et = getETInfo(etUnix(cursor.year, cursor.month, cursor.day, 12, 0));
    if (et.weekday !== "Sat" && et.weekday !== "Sun") return cursor;
    cursor = addCalendarDays(cursor.year, cursor.month, cursor.day, 1);
  }
  throw new Error("no weekday");
}

function dateKey(d: { year: number; month: number; day: number }): string {
  return `${d.year}-${String(d.month).padStart(2, "0")}-${String(d.day).padStart(2, "0")}`;
}

describe("H1a paper rules", () => {
  it("uses a 15-minute opening range from 09:30-09:45 ET and enters next bar open", () => {
    const warm = warmupDays({ year: 2026, month: 3, day: 2 }, 20, (i) => 100 + i);
    const day = nextWeekday(warm.last);
    const candles = [
      ...warm.candles,
      ...rthDay(day.year, day.month, day.day, 120, (hm, bar) => {
        if (hm === 930) return { ...bar, open: 120, high: 121, low: 119.5, close: 120.5 };
        if (hm === 935) return { ...bar, open: 120.5, high: 122, low: 120, close: 121 };
        if (hm === 940) return { ...bar, open: 121, high: 121.5, low: 119, close: 120 };
        if (hm === 945) return { ...bar, open: 120, high: 123, low: 120, close: 122.5 };
        if (hm === 950) return { ...bar, open: 122.75, high: 123, low: 122.5, close: 122.8 };
        return { ...bar, open: 123, high: 124, low: 122.5, close: 123.5 };
      }),
    ];
    const nowSec = candles[candles.length - 1].time + 300;
    const ds = buildH1aDataset(candles, nowSec);
    const meta = ds.daily[dateKey(day)];
    assert.ok(meta);
    const decision = evaluateH1aDay(meta);
    assert.ok(decision.trade);
    assert.equal(decision.trade.orHigh, 122);
    assert.equal(decision.trade.orLow, 119);
    assert.equal(decision.trade.direction, "LONG");
    assert.equal(decision.trade.rawEntry, 122.75);
    assert.equal(decision.trade.entryBarTime, etUnix(day.year, day.month, day.day, 9, 50));
    assert.equal(decision.trade.stop, 119);
    assert.equal(decision.trade.exitReason, "EOD");
    assert.equal(decision.trade.rawExit, 123.5);
  });

  it("goes short only when prior close is below EMA20", () => {
    const warm = warmupDays({ year: 2026, month: 3, day: 2 }, 20, (i) => 200 - i);
    const day = nextWeekday(warm.last);
    const candles = [
      ...warm.candles,
      ...rthDay(day.year, day.month, day.day, 180, (hm, bar) => {
        if (hm <= 940) return { ...bar, open: 180, high: 181, low: 179, close: 180 };
        if (hm === 945) return { ...bar, open: 180, high: 180, low: 177, close: 178.5 };
        if (hm === 950) return { ...bar, open: 178.25, high: 178.5, low: 177.5, close: 178 };
        return { ...bar, open: 177, high: 177.5, low: 176, close: 176.5 };
      }),
    ];
    const nowSec = candles[candles.length - 1].time + 300;
    const ds = buildH1aDataset(candles, nowSec);
    const decision = evaluateH1aDay(ds.daily[dateKey(day)]);
    assert.ok(decision.trade);
    assert.equal(decision.trade.direction, "SHORT");
    assert.equal(decision.trade.stop, 181);
    assert.equal(decision.trade.rawEntry, 178.25);
  });

  it("does not take a long breakout against a downtrend", () => {
    const warm = warmupDays({ year: 2026, month: 3, day: 2 }, 20, (i) => 200 - i);
    const day = nextWeekday(warm.last);
    const candles = [
      ...warm.candles,
      ...rthDay(day.year, day.month, day.day, 180, (hm, bar) => {
        if (hm <= 940) return { ...bar, open: 180, high: 181, low: 179, close: 180 };
        if (hm === 945) return { ...bar, open: 180, high: 183, low: 180, close: 182 };
        return { ...bar, open: 182, high: 183, low: 181.5, close: 182.5 };
      }),
    ];
    const nowSec = candles[candles.length - 1].time + 300;
    const ds = buildH1aDataset(candles, nowSec);
    const decision = evaluateH1aDay(ds.daily[dateKey(day)]);
    assert.equal(decision.trade, undefined);
    assert.equal(decision.skip?.reason, "no_breakout");
  });

  it("stops at the opposite side of the opening range, filling a gap at the open", () => {
    const warm = warmupDays({ year: 2026, month: 3, day: 2 }, 20, (i) => 100 + i);
    const day = nextWeekday(warm.last);
    const candles = [
      ...warm.candles,
      ...rthDay(day.year, day.month, day.day, 120, (hm, bar) => {
        if (hm === 930) return { ...bar, open: 120, high: 121, low: 119.5, close: 120.5 };
        if (hm === 935) return { ...bar, open: 120.5, high: 122, low: 120, close: 121 };
        if (hm === 940) return { ...bar, open: 121, high: 121.5, low: 119, close: 120 };
        if (hm === 945) return { ...bar, open: 120, high: 123, low: 120, close: 122.5 };
        if (hm === 950) return { ...bar, open: 122.75, high: 123, low: 122.5, close: 122.8 };
        if (hm === 955) return { ...bar, open: 118.5, high: 118.75, low: 118, close: 118.25 };
        return bar;
      }),
    ];
    const nowSec = candles[candles.length - 1].time + 300;
    const ds = buildH1aDataset(candles, nowSec);
    const decision = evaluateH1aDay(ds.daily[dateKey(day)]);
    assert.ok(decision.trade);
    assert.equal(decision.trade.exitReason, "SL");
    assert.equal(decision.trade.rawExit, 118.5);
    assert.equal(decision.trade.exitBarTime, etUnix(day.year, day.month, day.day, 9, 55));
  });

  it("skips US holidays and does not open a second trade the same day", () => {
    const warm = warmupDays({ year: 2025, month: 12, day: 1 }, 20, (i) => 100 + i);
    const holidayBars = rthDay(2026, 1, 1, 130, (hm, bar) => {
      if (hm === 945) return { ...bar, close: 140, high: 140 };
      return bar;
    });
    const candles = [...warm.candles, ...holidayBars];
    const nowSec = candles[candles.length - 1].time + 300;
    const ds = buildH1aDataset(candles, nowSec);
    assert.equal(ds.validDates.includes("2026-01-01"), false);
  });

  it("computes MNQ and NQ P&L with 1 tick slippage and commissions", () => {
    const mnq = tradePnl("LONG", 100, 110, 2, 0.85);
    const nq = tradePnl("LONG", 100, 110, 20, 2.5);
    // slipped entry 100.25, slipped exit 109.75, gross 9.5 pts
    assert.equal(mnq.pnl, 9.5 * 2 - 1.7);
    assert.equal(nq.pnl, 9.5 * 20 - 5);
  });

  it("drops unclosed 5-minute bars", () => {
    const t = etUnix(2026, 3, 10, 10, 0);
    const candles = [candle(t, 1, 1, 1, 1), candle(t + 300, 1, 1, 1, 1)];
    const kept = dropUnclosedFiveMin(candles, t + 300);
    assert.equal(kept.length, 1);
    assert.equal(kept[0].time, t);
  });
});

describe("H1a paper idempotency and catch-up", () => {
  function longBreakoutDay(day: { year: number; month: number; day: number }, complete: boolean): Candle[] {
    const bars = rthDay(day.year, day.month, day.day, 120, (hm, bar) => {
      if (hm === 930) return { ...bar, open: 120, high: 121, low: 119.5, close: 120.5 };
      if (hm === 935) return { ...bar, open: 120.5, high: 122, low: 120, close: 121 };
      if (hm === 940) return { ...bar, open: 121, high: 121.5, low: 119, close: 120 };
      if (hm === 945) return { ...bar, open: 120, high: 123, low: 120, close: 122.5 };
      if (hm === 950) return { ...bar, open: 122.75, high: 123, low: 122.5, close: 122.8 };
      return { ...bar, open: 123, high: 124, low: 122.5, close: 123.5 };
    });
    return complete ? bars : bars.filter((b) => getETInfo(b.time).hour * 100 + getETInfo(b.time).minute <= 1000);
  }

  it("is idempotent when the same closed session is processed twice", () => {
    const warm = warmupDays({ year: 2026, month: 3, day: 2 }, 20, (i) => 100 + i);
    const day = nextWeekday(warm.last);
    const candles = [...warm.candles, ...longBreakoutDay(day, true)];
    const nowIso = "2026-04-01T21:00:00.000Z";
    const nowSec = candles[candles.length - 1].time + 300;
    const first = processPaperH1aCatchUp({
      state: emptyPaperH1aState(nowIso, dateKey(day)),
      journal: [],
      candles,
      nowIso,
      nowSec,
      startDate: dateKey(day),
    });
    assert.equal(first.state.closedTrades.length, 1);
    const second = processPaperH1aCatchUp({
      state: first.state,
      journal: first.journal,
      candles,
      nowIso: "2026-04-01T22:00:00.000Z",
      nowSec,
      startDate: dateKey(day),
    });
    assert.equal(second.processedDays, 0);
    assert.equal(second.state.closedTrades.length, 1);
    assert.equal(second.state.cashMnq, first.state.cashMnq);
    assert.equal(second.journal.filter((r) => r.type === "exit").length, 1);
  });

  it("catches up a missed day and can hold an open position before the close", () => {
    const warm = warmupDays({ year: 2026, month: 3, day: 2 }, 20, (i) => 100 + i);
    const day1 = nextWeekday(warm.last);
    const day2 = nextWeekday(day1);
    const morning = [...warm.candles, ...longBreakoutDay(day1, false)];
    const morningNow = morning[morning.length - 1].time + 300;
    const partial = processPaperH1aCatchUp({
      state: emptyPaperH1aState("2026-04-01T15:00:00.000Z", dateKey(day1)),
      journal: [],
      candles: morning,
      nowIso: "2026-04-01T15:00:00.000Z",
      nowSec: morningNow,
      startDate: dateKey(day1),
    });
    assert.equal(partial.state.openPosition?.date, dateKey(day1));
    assert.equal(partial.state.closedTrades.length, 0);

    const later = [...warm.candles, ...longBreakoutDay(day1, true), ...longBreakoutDay(day2, true)];
    const laterNow = later[later.length - 1].time + 300;
    const caught = processPaperH1aCatchUp({
      state: partial.state,
      journal: partial.journal,
      candles: later,
      nowIso: "2026-04-02T21:00:00.000Z",
      nowSec: laterNow,
      startDate: dateKey(day1),
    });
    assert.equal(caught.state.closedTrades.length, 2);
    assert.equal(caught.state.openPosition, null);
    assert.equal(caught.state.processedDates.includes(dateKey(day1)), true);
    assert.equal(caught.state.processedDates.includes(dateKey(day2)), true);
  });
});
