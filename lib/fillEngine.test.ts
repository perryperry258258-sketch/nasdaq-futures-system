import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { Candle } from "./yahooFutures";
import { limitFillPrice, limitOrderFilled, simulateExit } from "./fillEngine";
import { tradeCostPoints } from "./futuresCost";

function bar(partial: Partial<Candle> & Pick<Candle, "open" | "high" | "low" | "close">, time = 1_700_000_000): Candle {
  return { time, volume: 1, ...partial };
}

describe("realistic fill rules", () => {
  it("does not fill a resting buy limit on a mere touch", () => {
    const touch = bar({ open: 101, high: 102, low: 100, close: 101 });
    assert.equal(limitOrderFilled("LONG", touch, 100, true), false);
    assert.equal(limitOrderFilled("LONG", touch, 100, false), true);
  });

  it("fills a resting buy limit only when price trades strictly through", () => {
    const through = bar({ open: 101, high: 102, low: 99.75, close: 100.5 });
    assert.equal(limitOrderFilled("LONG", through, 100, true), true);
    assert.equal(limitFillPrice("LONG", through, 100), 100);
  });

  it("does not book take-profit on the fill bar", () => {
    const candles = [
      bar({ open: 101, high: 110, low: 99.75, close: 109 }, 1000),
      bar({ open: 109, high: 111, low: 108, close: 110 }, 1300),
    ];
    const sim = simulateExit(candles, "LONG", 90, 110, 0, 2, true, true);
    assert.equal(sim.result, "WIN");
    assert.equal(sim.exitIndex, 1);
  });

  it("assumes stop-loss when TP and SL are both inside the same bar", () => {
    const candles = [bar({ open: 100, high: 120, low: 80, close: 100 }, 1000)];
    const sim = simulateExit(candles, "LONG", 90, 110, 0, 1, false, true);
    assert.equal(sim.result, "LOSS");
    assert.equal(sim.exitPrice, 90);
  });

  it("charges commission and market/stop slippage, not limit slippage", () => {
    const limitThenTp = tradeCostPoints("LIMIT", "LIMIT");
    const marketThenStop = tradeCostPoints("MARKET", "MARKET");
    assert.equal(limitThenTp, 0.25); // $5 round trip / $20
    assert.equal(marketThenStop, 0.75); // 2 ticks + commission
  });
});
