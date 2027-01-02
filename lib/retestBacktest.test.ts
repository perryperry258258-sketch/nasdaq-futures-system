import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { Candle } from "./yahooFutures";
import { detectFromOpen } from "./retestCore";

function c(time: number, open: number, high: number, low: number, close: number, volume = 10): Candle {
  return { time, open, high, low, close, volume };
}

describe("retest detection fill modes", () => {
  const open = 1_700_000_000;
  // 3-bar window so the unit test stays small; detectFromOpen only needs windowBars.
  const windowBars = 3;

  function series(after: Candle[]): Candle[] {
    const window = [
      c(open, 100, 101, 99, 100, 5),
      c(open + 300, 100, 102, 99, 101, 50), // reference candle
      c(open + 600, 101, 101.5, 100, 101, 8),
    ];
    return [...window, ...after];
  }

  it("limit mode fills a false breakout that trades through, without using the close to skip it", () => {
    const candles = series([
      c(open + 900, 102, 104, 102, 103.5, 20), // breakout close above 102
      c(open + 1200, 103, 103.2, 101.5, 101.75, 20), // trades through 102 and closes back below
    ]);
    const det = detectFromOpen(candles, 0, windowBars, 5, "points", "limit");
    assert.equal(det.direction, "LONG");
    assert.equal(det.retestBarIdx, 4);
    assert.equal(det.closedBackThrough, true);
  });

  it("idealized mode skips the same false breakout using the pullback close", () => {
    const candles = series([
      c(open + 900, 102, 104, 102, 103.5, 20),
      c(open + 1200, 103, 103.2, 101.5, 101.75, 20),
    ]);
    const det = detectFromOpen(candles, 0, windowBars, 5, "points", "idealized");
    assert.equal(det.retestBarIdx, null);
    assert.equal(det.closedBackThrough, true);
  });

  it("limit mode does not fill when price only comes within tolerance", () => {
    const candles = series([
      c(open + 900, 102, 104, 102, 103.5, 20),
      c(open + 1200, 103.5, 104, 102.5, 103.2, 20), // low 102.5 is within 5 pts of 102, but never through
    ]);
    const limit = detectFromOpen(candles, 0, windowBars, 5, "points", "limit");
    const idealized = detectFromOpen(candles, 0, windowBars, 5, "points", "idealized");
    assert.equal(limit.retestBarIdx, null);
    assert.equal(idealized.retestBarIdx, 4);
  });
});
