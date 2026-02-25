import { WAD, ZERO } from "./constants";

/**
 * Calculate share price from total assets and total supply
 * @param totalAssets - Total assets in the vault
 * @param totalSupply - Total shares in the vault
 * @returns Share price scaled by WAD (1e18)
 */
export function calculateSharePrice(totalAssets: bigint, totalSupply: bigint): bigint {
  if (totalSupply === ZERO) {
    return WAD; // 1:1 ratio when no shares exist
  }
  return (totalAssets * WAD) / totalSupply;
}

/**
 * Calculate weighted average entry price after a deposit
 * @param currentShares - Current shares held before deposit
 * @param currentAvgEntryPrice - Current weighted average entry price
 * @param newShares - New shares being added
 * @param currentSharePrice - Current share price at deposit time
 * @returns New weighted average entry price
 */
export function calculateNewAvgEntryPrice(
  currentShares: bigint,
  currentAvgEntryPrice: bigint,
  newShares: bigint,
  currentSharePrice: bigint
): bigint {
  const totalShares = currentShares + newShares;
  if (totalShares === ZERO) {
    return WAD;
  }
  
  const currentValue = currentShares * currentAvgEntryPrice;
  const newValue = newShares * currentSharePrice;
  
  return (currentValue + newValue) / totalShares;
}

/**
 * Calculate realized PnL when withdrawing
 * @param sharesToBurn - Number of shares being withdrawn
 * @param assetsReceived - Assets received from withdrawal
 * @param avgEntryPrice - User's average entry price (scaled by WAD)
 * @returns Realized PnL (positive = profit, negative = loss)
 */
export function calculateRealizedPnl(
  sharesToBurn: bigint,
  assetsReceived: bigint,
  avgEntryPrice: bigint
): bigint {
  // Cost basis = shares * avgEntryPrice / WAD
  const costBasis = (sharesToBurn * avgEntryPrice) / WAD;
  
  // Realized PnL = proceeds - cost basis
  return assetsReceived - costBasis;
}

/**
 * Calculate unrealized PnL for a position
 * @param shares - Current shares held
 * @param currentSharePrice - Current share price (scaled by WAD)
 * @param avgEntryPrice - User's average entry price (scaled by WAD)
 * @returns Unrealized PnL (positive = profit, negative = loss)
 */
export function calculateUnrealizedPnl(
  shares: bigint,
  currentSharePrice: bigint,
  avgEntryPrice: bigint
): bigint {
  // Current value = shares * currentSharePrice / WAD
  const currentValue = (shares * currentSharePrice) / WAD;
  
  // Cost basis = shares * avgEntryPrice / WAD
  const costBasis = (shares * avgEntryPrice) / WAD;
  
  return currentValue - costBasis;
}

/**
 * Convert assets to shares using share price
 * @param assets - Amount of assets
 * @param sharePrice - Current share price (scaled by WAD)
 * @returns Equivalent shares
 */
export function assetsToShares(assets: bigint, sharePrice: bigint): bigint {
  if (sharePrice === ZERO) {
    return assets; // 1:1 if no price
  }
  return (assets * WAD) / sharePrice;
}

/**
 * Convert shares to assets using share price
 * @param shares - Amount of shares
 * @param sharePrice - Current share price (scaled by WAD)
 * @returns Equivalent assets
 */
export function sharesToAssets(shares: bigint, sharePrice: bigint): bigint {
  return (shares * sharePrice) / WAD;
}
