import { Candle } from "./yahooFutures";

// 真實成交模擬：只根據已收盤K棒決策；限價須價格嚴格穿越才成交；
// 成交當根不可記止盈；同一根K棒同時碰到止盈與止損時一律算止損。

export type TradeDirection = "LONG" | "SHORT";
export type TradeResult = "WIN" | "LOSS" | "TIMEEXIT";

export interface ExitSimulation {
  result: TradeResult;
  exitIndex: number;
  exitPrice: number;
}

const ROLL_GAP_POINTS = 80;

export function isUtcMidnightRollGap(prev: Candle, bar: Candle): boolean {
  const iso = new Date(bar.time * 1000).toISOString();
  return iso.includes("T00:00:00") && Math.abs(bar.open - prev.close) >= ROLL_GAP_POINTS;
}

// 限價買單：價格必須嚴格低於限價才成交；賣單：必須嚴格高於限價。
export function limitOrderFilled(
  direction: TradeDirection,
  bar: Candle,
  limitPrice: number,
  strict: boolean = true
): boolean {
  if (direction === "LONG") return strict ? bar.low < limitPrice : bar.low <= limitPrice;
  return strict ? bar.high > limitPrice : bar.high >= limitPrice;
}

// 若開盤已穿越限價，以開盤價成交（對交易者較有利的跳空）；否則以限價成交。
export function limitFillPrice(direction: TradeDirection, bar: Candle, limitPrice: number): number {
  return direction === "LONG" ? Math.min(bar.open, limitPrice) : Math.max(bar.open, limitPrice);
}

export function stopHit(direction: TradeDirection, bar: Candle, stopLoss: number): boolean {
  return direction === "LONG" ? bar.low <= stopLoss : bar.high >= stopLoss;
}

export function takeProfitHit(
  direction: TradeDirection,
  bar: Candle,
  takeProfit: number,
  strictLimit: boolean = true
): boolean {
  if (direction === "LONG") return strictLimit ? bar.high > takeProfit : bar.high >= takeProfit;
  return strictLimit ? bar.low < takeProfit : bar.low <= takeProfit;
}

// 停損若開盤已跳空穿越，以開盤價成交（比停損價更差）。
export function stopFillPrice(direction: TradeDirection, bar: Candle, stopLoss: number): number {
  return direction === "LONG" ? Math.min(bar.open, stopLoss) : Math.max(bar.open, stopLoss);
}

export function simulateExit(
  candles: Candle[],
  direction: TradeDirection,
  stopLoss: number,
  takeProfit: number,
  startIdx: number,
  exitLimit: number,
  sameBarNoTP: boolean,
  strictLimitTP: boolean = true
): ExitSimulation {
  let result: TradeResult = "TIMEEXIT";
  let exitIndex = startIdx;
  let exitPrice = candles[startIdx].close;

  for (let j = startIdx; j < exitLimit && j < candles.length; j++) {
    const bar = candles[j];
    if (j > startIdx && isUtcMidnightRollGap(candles[j - 1], bar)) {
      exitIndex = j - 1;
      exitPrice = candles[j - 1].close;
      result = "TIMEEXIT";
      break;
    }

    const hitSL = stopHit(direction, bar, stopLoss);
    const hitTP = takeProfitHit(direction, bar, takeProfit, strictLimitTP);

    // 保守：先看停損。成交當根若 sameBarNoTP，不可記止盈（無法知道盤中先後）。
    if (hitSL) {
      exitIndex = j;
      exitPrice = stopFillPrice(direction, bar, stopLoss);
      result = "LOSS";
      break;
    }
    if (hitTP && !(sameBarNoTP && j === startIdx)) {
      exitIndex = j;
      exitPrice = takeProfit;
      result = "WIN";
      break;
    }
    exitIndex = j;
    exitPrice = bar.close;
  }

  return { result, exitIndex, exitPrice };
}
