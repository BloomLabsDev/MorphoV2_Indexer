/**
 * Utility functions for Adapter entity creation and management
 */

import type {
  Adapter,
  AdapterInvestment,
  AdapterRedemption,
  AdapterFactory,
  VaultTransaction,
  ZeroXMorphoAdapterFactory_Create0xMorphoAdapter,
  ZeroXMorphoAdapterFactory_ImplementationUpdated,
  ZeroXMorphoAdapterFactory_OwnershipTransferred,
  ZeroXMorphoAdapter_AssetsAllocated,
  ZeroXMorphoAdapter_AssetsDeallocated,
  ZeroXMorphoAdapter_InvestmentExecuted,
  ZeroXMorphoAdapter_RedemptionExecuted,
  ZeroXMorphoAdapter_RWAPurchasedFromIdle,
  ZeroXMorphoAdapter_RWASoldToRealized,
  ZeroXMorphoAdapter_LiquidityShortfall,
} from "generated";

// ============================================================
// Constants
// ============================================================

export const ADAPTER_TX_TYPE = {
  // Adapter events
  ASSETS_ALLOCATED: "ASSETS_ALLOCATED",
  ASSETS_DEALLOCATED: "ASSETS_DEALLOCATED",
  INVESTMENT_EXECUTED: "INVESTMENT_EXECUTED",
  REDEMPTION_EXECUTED: "REDEMPTION_EXECUTED",
  RWA_PURCHASED: "RWA_PURCHASED",
  RWA_SOLD: "RWA_SOLD",
  LIQUIDITY_SHORTFALL: "LIQUIDITY_SHORTFALL",
  // Factory events
  ADAPTER_CREATED: "ADAPTER_CREATED",
} as const;

// ============================================================
// Entity Factories
// ============================================================

export function createAdapter(
  adapterAddress: string,
  vaultAddress: string,
  factoryAddress: string,
  orderbookAddress: string,
  orgAddress: string,
  timestamp: bigint
): Adapter {
  return {
    id: adapterAddress.toLowerCase(),
    vault_id: vaultAddress.toLowerCase(),
    factory_id: factoryAddress.toLowerCase(),
    orderbookAddress: orderbookAddress.toLowerCase(),
    orgAddress: orgAddress.toLowerCase(),
    totalAllocated: 0n,
    totalDeallocated: 0n,
    totalInvested: 0n,
    totalRedeemed: 0n,
    totalRWABought: 0n,
    totalRWASold: 0n,
    currentIdleAssets: 0n,
    currentRWAHoldings: 0n,
    allocationCount: 0,
    deallocationCount: 0,
    investmentCount: 0,
    redemptionCount: 0,
    createdAt: timestamp,
    lastUpdatedAt: timestamp,
  };
}

export function createAdapterFactory(
  factoryAddress: string,
  implementation: string,
  owner: string,
  timestamp: bigint
): AdapterFactory {
  return {
    id: factoryAddress.toLowerCase(),
    implementation: implementation.toLowerCase(),
    owner: owner.toLowerCase(),
    adapterCount: 0,
    createdAt: timestamp,
    lastUpdatedAt: timestamp,
  };
}

export function createAdapterInvestment(
  txHash: string,
  logIndex: number,
  adapterAddress: string,
  vaultAddress: string,
  usdcAmount: bigint,
  rwaReceived: bigint,
  executionPrice: bigint,
  oraclePrice: bigint,
  vaultSharePrice: bigint,
  timestamp: bigint,
  blockNumber: bigint
): AdapterInvestment {
  return {
    id: `${txHash}_${logIndex}`,
    adapter_id: adapterAddress.toLowerCase(),
    vault_id: vaultAddress.toLowerCase(),
    usdcAmount: usdcAmount,
    rwaReceived: rwaReceived,
    executionPrice: executionPrice,
    oraclePrice: oraclePrice,
    vaultSharePrice: vaultSharePrice,
    timestamp: timestamp,
    blockNumber: blockNumber,
    transactionHash: txHash,
  };
}

export function createAdapterRedemption(
  txHash: string,
  logIndex: number,
  adapterAddress: string,
  vaultAddress: string,
  rwaAmount: bigint,
  usdcReceived: bigint,
  executionPrice: bigint,
  oraclePrice: bigint,
  vaultSharePrice: bigint,
  timestamp: bigint,
  blockNumber: bigint
): AdapterRedemption {
  return {
    id: `${txHash}_${logIndex}`,
    adapter_id: adapterAddress.toLowerCase(),
    vault_id: vaultAddress.toLowerCase(),
    rwaAmount: rwaAmount,
    usdcReceived: usdcReceived,
    executionPrice: executionPrice,
    oraclePrice: oraclePrice,
    vaultSharePrice: vaultSharePrice,
    timestamp: timestamp,
    blockNumber: blockNumber,
    transactionHash: txHash,
  };
}

export function createVaultTransaction(
  txHash: string,
  logIndex: number,
  userAddress: string,
  contractAddress: string,
  txType: string,
  timestamp: bigint,
  blockNumber: bigint,
  options: {
    assets?: bigint;
    shares?: bigint;
    sharePrice?: bigint;
    rwaAmount?: bigint;
    executionPrice?: bigint;
    oraclePrice?: bigint;
    vault_id?: string;
    adapter_id?: string;
  } = {}
): VaultTransaction {
  return {
    id: `${txHash}_${logIndex}`,
    userAddress: userAddress.toLowerCase(),
    contractAddress: contractAddress.toLowerCase(),
    txType: txType,
    assets: options.assets,
    shares: options.shares,
    sharePrice: options.sharePrice,
    rwaAmount: options.rwaAmount,
    executionPrice: options.executionPrice,
    oraclePrice: options.oraclePrice,
    timestamp: timestamp,
    blockNumber: blockNumber,
    transactionHash: txHash,
    logIndex: logIndex,
    vault_id: options.vault_id?.toLowerCase(),
    adapter_id: options.adapter_id?.toLowerCase(),
  };
}

// ============================================================
// State Reconstruction Helpers
// ============================================================

/**
 * Recalculate current idle assets from cumulative counters
 * Formula: totalAllocated - totalInvested + totalRedeemed - totalDeallocated
 */
export function calculateIdleAssets(adapter: Adapter): bigint {
  return adapter.totalAllocated - adapter.totalInvested + adapter.totalRedeemed - adapter.totalDeallocated;
}

/**
 * Recalculate current RWA holdings from cumulative counters
 * Formula: totalRWABought - totalRWASold
 */
export function calculateRWAHoldings(adapter: Adapter): bigint {
  return adapter.totalRWABought - adapter.totalRWASold;
}

// ============================================================
// Raw Event Factories
// ============================================================

export function createRawCreate0xMorphoAdapter(
  txHash: string,
  logIndex: number,
  parentVault: string,
  orderbook: string,
  org: string,
  adapter: string,
  blockNumber: bigint,
  blockTimestamp: bigint
): ZeroXMorphoAdapterFactory_Create0xMorphoAdapter {
  return {
    id: `${txHash}_${logIndex}`,
    parentVault: parentVault.toLowerCase(),
    orderbook: orderbook.toLowerCase(),
    org: org.toLowerCase(),
    adapter: adapter.toLowerCase(),
    blockNumber: blockNumber,
    blockTimestamp: blockTimestamp,
    transactionHash: txHash,
  };
}

export function createRawImplementationUpdated(
  txHash: string,
  logIndex: number,
  oldImplementation: string,
  newImplementation: string,
  blockNumber: bigint,
  blockTimestamp: bigint
): ZeroXMorphoAdapterFactory_ImplementationUpdated {
  return {
    id: `${txHash}_${logIndex}`,
    oldImplementation: oldImplementation.toLowerCase(),
    newImplementation: newImplementation.toLowerCase(),
    blockNumber: blockNumber,
    blockTimestamp: blockTimestamp,
    transactionHash: txHash,
  };
}

export function createRawOwnershipTransferred(
  txHash: string,
  logIndex: number,
  previousOwner: string,
  newOwner: string,
  blockNumber: bigint,
  blockTimestamp: bigint
): ZeroXMorphoAdapterFactory_OwnershipTransferred {
  return {
    id: `${txHash}_${logIndex}`,
    previousOwner: previousOwner.toLowerCase(),
    newOwner: newOwner.toLowerCase(),
    blockNumber: blockNumber,
    blockTimestamp: blockTimestamp,
    transactionHash: txHash,
  };
}

export function createRawAssetsAllocated(
  txHash: string,
  logIndex: number,
  adapterAddress: string,
  assets: bigint,
  totalIdleAssets: bigint,
  blockNumber: bigint,
  blockTimestamp: bigint
): ZeroXMorphoAdapter_AssetsAllocated {
  return {
    id: `${txHash}_${logIndex}`,
    assets: assets,
    totalIdleAssets: totalIdleAssets,
    blockNumber: blockNumber,
    blockTimestamp: blockTimestamp,
    transactionHash: txHash,
    adapter_id: adapterAddress.toLowerCase(),
  };
}

export function createRawAssetsDeallocated(
  txHash: string,
  logIndex: number,
  adapterAddress: string,
  assets: bigint,
  blockNumber: bigint,
  blockTimestamp: bigint
): ZeroXMorphoAdapter_AssetsDeallocated {
  return {
    id: `${txHash}_${logIndex}`,
    assets: assets,
    blockNumber: blockNumber,
    blockTimestamp: blockTimestamp,
    transactionHash: txHash,
    adapter_id: adapterAddress.toLowerCase(),
  };
}

export function createRawInvestmentExecuted(
  txHash: string,
  logIndex: number,
  adapterAddress: string,
  vault: string,
  usdcAmount: bigint,
  rwaReceived: bigint,
  executionPrice: bigint,
  oraclePrice: bigint,
  timestamp: bigint,
  blockNumber: bigint
): ZeroXMorphoAdapter_InvestmentExecuted {
  return {
    id: `${txHash}_${logIndex}`,
    vault: vault.toLowerCase(),
    usdcAmount: usdcAmount,
    rwaReceived: rwaReceived,
    executionPrice: executionPrice,
    oraclePrice: oraclePrice,
    timestamp: timestamp,
    blockNumber: blockNumber,
    transactionHash: txHash,
    adapter_id: adapterAddress.toLowerCase(),
  };
}

export function createRawRedemptionExecuted(
  txHash: string,
  logIndex: number,
  adapterAddress: string,
  vault: string,
  rwaAmount: bigint,
  usdcReceived: bigint,
  executionPrice: bigint,
  oraclePrice: bigint,
  timestamp: bigint,
  blockNumber: bigint
): ZeroXMorphoAdapter_RedemptionExecuted {
  return {
    id: `${txHash}_${logIndex}`,
    vault: vault.toLowerCase(),
    rwaAmount: rwaAmount,
    usdcReceived: usdcReceived,
    executionPrice: executionPrice,
    oraclePrice: oraclePrice,
    timestamp: timestamp,
    blockNumber: blockNumber,
    transactionHash: txHash,
    adapter_id: adapterAddress.toLowerCase(),
  };
}

export function createRawRWAPurchasedFromIdle(
  txHash: string,
  logIndex: number,
  adapterAddress: string,
  usdcSpent: bigint,
  rwaReceived: bigint,
  maxPrice: bigint,
  blockNumber: bigint,
  blockTimestamp: bigint
): ZeroXMorphoAdapter_RWAPurchasedFromIdle {
  return {
    id: `${txHash}_${logIndex}`,
    usdcSpent: usdcSpent,
    rwaReceived: rwaReceived,
    maxPrice: maxPrice,
    blockNumber: blockNumber,
    blockTimestamp: blockTimestamp,
    transactionHash: txHash,
    adapter_id: adapterAddress.toLowerCase(),
  };
}

export function createRawRWASoldToRealized(
  txHash: string,
  logIndex: number,
  adapterAddress: string,
  rwaSold: bigint,
  usdcReceived: bigint,
  minPrice: bigint,
  blockNumber: bigint,
  blockTimestamp: bigint
): ZeroXMorphoAdapter_RWASoldToRealized {
  return {
    id: `${txHash}_${logIndex}`,
    rwaSold: rwaSold,
    usdcReceived: usdcReceived,
    minPrice: minPrice,
    blockNumber: blockNumber,
    blockTimestamp: blockTimestamp,
    transactionHash: txHash,
    adapter_id: adapterAddress.toLowerCase(),
  };
}

export function createRawLiquidityShortfall(
  txHash: string,
  logIndex: number,
  adapterAddress: string,
  requested: bigint,
  available: bigint,
  shortfall: bigint,
  blockNumber: bigint,
  blockTimestamp: bigint
): ZeroXMorphoAdapter_LiquidityShortfall {
  return {
    id: `${txHash}_${logIndex}`,
    requested: requested,
    available: available,
    shortfall: shortfall,
    blockNumber: blockNumber,
    blockTimestamp: blockTimestamp,
    transactionHash: txHash,
    adapter_id: adapterAddress.toLowerCase(),
  };
}
