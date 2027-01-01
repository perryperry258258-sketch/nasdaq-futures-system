// NQ期貨的交易成本模型——這裡刻意不沿用crypto版本的「手續費用%表示」（lib/backtest.ts
// 的 FEE_PCT/SLIPPAGE_PCT），因為期貨的成本結構本質上不一樣：
// - 加密貨幣交易所的手續費是「成交金額的百分比」（例如0.1%）
// - 期貨的手續費是「每口合約固定金額」（例如一趟交易來回$4-5美金），跟價格高低無關
// - 期貨的滑價通常用「跳動點數(tick)」描述，不是百分比
// 如果硬套crypto的%模型，算出來的成本會嚴重失真（NQ一口合約市值動輒60萬美金，
// 0.1%就是600美金，遠高於真實的期貨手續費）。
//
// 【誠實揭露：這些數字是估計值，不是你實際券商的真實費率】
// 下面用的是一般散戶期貨帳戶的常見水準，實際費率因券商、帳戶類型而異，正式使用前
// 應該換成你自己帳戶的真實費率。
//
// 真實成交規則：限價單（進場限價、止盈限價）滑價為0；市價單與停損單預設滑價1 tick。
// 手續費預設每邊 $2.50／口 NQ。

export const NQ_POINT_VALUE_USD = 20; // 標準NQ合約：1點=20美金（micro的MNQ是1點=2美金）
export const NQ_TICK_SIZE = 0.25; // 最小跳動點數
export const COMMISSION_USD_PER_SIDE = 2.5; // 每口合約單邊手續費估計值（進場+出場各算一次）
export const SLIPPAGE_TICKS_PER_SIDE = 1; // 市價／停損每邊滑價估計：1個跳動點

export type FillKind = "LIMIT" | "MARKET";

export interface CostConfig {
  pointValueUsd: number;
  tickSize: number;
  commissionUsdPerSide: number;
  slippageTicks: number;
}

export const DEFAULT_NQ_COST: CostConfig = {
  pointValueUsd: NQ_POINT_VALUE_USD,
  tickSize: NQ_TICK_SIZE,
  commissionUsdPerSide: COMMISSION_USD_PER_SIDE,
  slippageTicks: SLIPPAGE_TICKS_PER_SIDE,
};

export function resolveCostConfig(partial?: Partial<CostConfig>): CostConfig {
  return { ...DEFAULT_NQ_COST, ...partial };
}

// 一趟交易的總成本（點數）。限價邊不加滑價；市價／停損邊加 slippageTicks。
export function tradeCostPoints(
  entryKind: FillKind,
  exitKind: FillKind,
  cost: CostConfig = DEFAULT_NQ_COST
): number {
  const slipTicks =
    (entryKind === "MARKET" ? cost.slippageTicks : 0) + (exitKind === "MARKET" ? cost.slippageTicks : 0);
  const slippagePoints = slipTicks * cost.tickSize;
  const commissionPoints = (cost.commissionUsdPerSide * 2) / cost.pointValueUsd;
  return slippagePoints + commissionPoints;
}

// 舊介面：假設進出場兩邊都是市價（各1 tick滑價）。新回測請改用 tradeCostPoints。
export function roundTripCostPoints(cost: CostConfig = DEFAULT_NQ_COST): number {
  return tradeCostPoints("MARKET", "MARKET", cost);
}
