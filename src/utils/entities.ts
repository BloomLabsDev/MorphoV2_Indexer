import { WAD, ZERO, ZERO_ADDRESS, INITIAL_SHARE_PRICE } from "./constants";
import type {
  Vault,
  User,
  UserVaultPosition,
  UserTransaction,
  VaultSnapshot,
} from "generated";

// Type for transaction type enum
export type TransactionTypeEnum = "DEPOSIT" | "WITHDRAW" | "TRANSFER_IN" | "TRANSFER_OUT";

/**
 * Generate a unique event ID
 */
export function generateEventId(chainId: number, blockNumber: bigint, logIndex: number): string {
  return `${chainId}_${blockNumber.toString()}_${logIndex}`;
}

/**
 * Generate user vault position ID
 */
export function generatePositionId(userAddress: string, vaultAddress: string): string {
  return `${userAddress.toLowerCase()}_${vaultAddress.toLowerCase()}`;
}

/**
 * Generate user transaction ID
 */
export function generateTransactionId(txHash: string, logIndex: number): string {
  return `${txHash}_${logIndex}`;
}

/**
 * Generate vault snapshot ID
 */
export function generateSnapshotId(vaultAddress: string, blockNumber: bigint, logIndex: number): string {
  return `${vaultAddress.toLowerCase()}_${blockNumber.toString()}_${logIndex}`;
}

/**
 * Create initial Vault entity
 */
export function createVault(
  vaultAddress: string,
  owner: string,
  asset: string,
  blockTimestamp: bigint,
  blockNumber: bigint,
  txHash: string
): Vault {
  return {
    id: vaultAddress.toLowerCase(),
    address: vaultAddress.toLowerCase(),
    asset: asset.toLowerCase(),
    owner: owner.toLowerCase(),
    curator: undefined,
    name: undefined,
    symbol: undefined,
    totalAssets: ZERO,
    totalSupply: ZERO,
    sharePrice: INITIAL_SHARE_PRICE,
    performanceFee: ZERO,
    managementFee: ZERO,
    performanceFeeRecipient: undefined,
    managementFeeRecipient: undefined,
    createdAt: blockTimestamp,
    createdAtBlock: blockNumber,
    createdTxHash: txHash,
    lastUpdatedAt: blockTimestamp,
    lastUpdatedAtBlock: blockNumber,
  };
}

/**
 * Create initial User entity
 */
export function createUser(
  userAddress: string,
  blockTimestamp: bigint,
  blockNumber: bigint
): User {
  return {
    id: userAddress.toLowerCase(),
    address: userAddress.toLowerCase(),
    firstSeenAt: blockTimestamp,
    firstSeenAtBlock: blockNumber,
  };
}

/**
 * Create initial UserVaultPosition entity
 */
export function createUserVaultPosition(
  userAddress: string,
  vaultAddress: string,
  blockTimestamp: bigint,
  blockNumber: bigint,
  txHash: string
): UserVaultPosition {
  return {
    id: generatePositionId(userAddress, vaultAddress),
    user_id: userAddress.toLowerCase(),
    vault_id: vaultAddress.toLowerCase(),
    shares: ZERO,
    totalDeposited: ZERO,
    totalWithdrawn: ZERO,
    totalSharesMinted: ZERO,
    totalSharesBurned: ZERO,
    avgEntryPrice: INITIAL_SHARE_PRICE,
    costBasis: ZERO,
    currentValue: ZERO,
    realizedPnl: ZERO,
    unrealizedPnl: ZERO,
    totalPnl: ZERO,
    lastUpdatedAt: blockTimestamp,
    lastUpdatedAtBlock: blockNumber,
    lastTransactionHash: txHash,
  };
}

/**
 * Create UserTransaction entity
 */
export function createUserTransaction(
  txHash: string,
  logIndex: number,
  userAddress: string,
  vaultAddress: string,
  txType: TransactionTypeEnum,
  assets: bigint | undefined,
  shares: bigint,
  sharePrice: bigint,
  blockNumber: bigint,
  blockTimestamp: bigint
): UserTransaction {
  return {
    id: generateTransactionId(txHash, logIndex),
    user_id: userAddress.toLowerCase(),
    vault_id: vaultAddress.toLowerCase(),
    txType: txType,
    assets: assets,
    shares: shares,
    sharePrice: sharePrice,
    blockNumber: blockNumber,
    blockTimestamp: blockTimestamp,
    transactionHash: txHash,
    logIndex: logIndex,
  };
}

/**
 * Create VaultSnapshot entity
 */
export function createVaultSnapshot(
  vaultAddress: string,
  totalAssets: bigint,
  totalSupply: bigint,
  sharePrice: bigint,
  blockNumber: bigint,
  blockTimestamp: bigint,
  txHash: string,
  logIndex: number
): VaultSnapshot {
  return {
    id: generateSnapshotId(vaultAddress, blockNumber, logIndex),
    vault_id: vaultAddress.toLowerCase(),
    totalAssets: totalAssets,
    totalSupply: totalSupply,
    sharePrice: sharePrice,
    blockNumber: blockNumber,
    blockTimestamp: blockTimestamp,
    transactionHash: txHash,
    logIndex: logIndex,
  };
}

/**
 * Check if an address is the zero address
 */
export function isZeroAddress(address: string): boolean {
  return address.toLowerCase() === ZERO_ADDRESS.toLowerCase();
}
