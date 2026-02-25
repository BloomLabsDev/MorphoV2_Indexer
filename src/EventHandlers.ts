/*
 * Morpho Vault V2 Indexer with comprehensive state tracking
 * Includes: Vault state, User positions, PnL calculations, Historical snapshots
 * Docs: https://docs.envio.dev
 */
import {
  VaultV2,
  ZeroXMorphoAdapterFactory,
  ZeroXMorphoAdapter,
  Vault,
  VaultSnapshot,
  User,
  UserVaultPosition,
  UserTransaction,
  Adapter,
  AdapterFactory,
  VaultV2_Abdicate,
  VaultV2_Accept,
  VaultV2_AccrueInterest,
  VaultV2_AddAdapter,
  VaultV2_Allocate,
  VaultV2_AllowanceUpdatedByTransferFrom,
  VaultV2_Approval,
  VaultV2_Constructor,
  VaultV2_Deallocate,
  VaultV2_DecreaseAbsoluteCap,
  VaultV2_DecreaseRelativeCap,
  VaultV2_DecreaseTimelock,
  VaultV2_Deposit,
  VaultV2_ForceDeallocate,
  VaultV2_IncreaseAbsoluteCap,
  VaultV2_IncreaseRelativeCap,
  VaultV2_IncreaseTimelock,
  VaultV2_Permit,
  VaultV2_RemoveAdapter,
  VaultV2_Revoke,
  VaultV2_SetAdapterRegistry,
  VaultV2_SetCurator,
  VaultV2_SetForceDeallocatePenalty,
  VaultV2_SetIsAllocator,
  VaultV2_SetIsSentinel,
  VaultV2_SetLiquidityAdapterAndData,
  VaultV2_SetManagementFee,
  VaultV2_SetManagementFeeRecipient,
  VaultV2_SetMaxRate,
  VaultV2_SetName,
  VaultV2_SetOwner,
  VaultV2_SetPerformanceFee,
  VaultV2_SetPerformanceFeeRecipient,
  VaultV2_SetReceiveAssetsGate,
  VaultV2_SetReceiveSharesGate,
  VaultV2_SetSendAssetsGate,
  VaultV2_SetSendSharesGate,
  VaultV2_SetSymbol,
  VaultV2_Submit,
  VaultV2_Transfer,
  VaultV2_Withdraw,
} from "generated";
import {
  ADAPTER_TX_TYPE,
  createAdapter,
  createAdapterFactory,
  createAdapterInvestment,
  createAdapterRedemption,
  createVaultTransaction,
  calculateIdleAssets,
  calculateRWAHoldings,
  createRawCreate0xMorphoAdapter,
  createRawImplementationUpdated,
  createRawOwnershipTransferred,
  createRawAssetsAllocated,
  createRawAssetsDeallocated,
  createRawInvestmentExecuted,
  createRawRedemptionExecuted,
  createRawRWAPurchasedFromIdle,
  createRawRWASoldToRealized,
  createRawLiquidityShortfall,
} from "./utils/adapterEntities";

import { WAD, ZERO, ZERO_ADDRESS, INITIAL_SHARE_PRICE } from "./utils/constants";
import {
  calculateSharePrice,
  calculateNewAvgEntryPrice,
  calculateRealizedPnl,
} from "./utils/pnl";
import {
  generateEventId,
  generatePositionId,
  createVault,
  createUser,
  createUserVaultPosition,
  createUserTransaction,
  createVaultSnapshot,
  isZeroAddress,
  type TransactionTypeEnum,
} from "./utils/entities";

// ============================================
// Helper Functions
// ============================================

/**
 * Get or create User entity
 */
async function getOrCreateUser(
  context: any,
  userAddress: string,
  blockTimestamp: bigint,
  blockNumber: bigint
): Promise<User> {
  const userId = userAddress.toLowerCase();
  let user = await context.User.get(userId);
  
  if (!user) {
    user = createUser(userAddress, blockTimestamp, blockNumber);
    context.User.set(user);
  }
  
  return user;
}

/**
 * Get or create Vault entity (returns null if vault doesn't exist and we can't create it)
 */
async function getVault(context: any, vaultAddress: string): Promise<Vault | undefined> {
  return await context.Vault.get(vaultAddress.toLowerCase());
}

/**
 * Get or create UserVaultPosition entity
 */
async function getOrCreatePosition(
  context: any,
  userAddress: string,
  vaultAddress: string,
  blockTimestamp: bigint,
  blockNumber: bigint,
  txHash: string
): Promise<UserVaultPosition> {
  const positionId = generatePositionId(userAddress, vaultAddress);
  let position = await context.UserVaultPosition.get(positionId);
  
  if (!position) {
    position = createUserVaultPosition(userAddress, vaultAddress, blockTimestamp, blockNumber, txHash);
    context.UserVaultPosition.set(position);
  }
  
  return position;
}

// ============================================
// Core Event Handlers
// ============================================

// Constructor - Creates initial Vault entity
VaultV2.Constructor.handler(async ({ event, context }) => {
  const vaultAddress = event.srcAddress;
  const blockTimestamp = BigInt(event.block.timestamp);
  const blockNumber = BigInt(event.block.number);
  const txHash = event.transaction.hash;
  
  // Create Vault entity
  const vault = createVault(
    vaultAddress,
    event.params.owner,
    event.params.asset,
    blockTimestamp,
    blockNumber,
    txHash
  );
  context.Vault.set(vault);
  
  // Store the event
  const entity: VaultV2_Constructor = {
    id: generateEventId(event.chainId, blockNumber, event.logIndex),
    owner: event.params.owner,
    asset: event.params.asset,
    vault_id: vaultAddress.toLowerCase(),
    blockNumber: blockNumber,
    blockTimestamp: blockTimestamp,
    transactionHash: txHash,
    logIndex: event.logIndex,
  };
  context.VaultV2_Constructor.set(entity);
});

// Deposit - Track deposit metadata only (share balance is handled by Transfer handler)
VaultV2.Deposit.handler(async ({ event, context }) => {
  const vaultAddress = event.srcAddress;
  const blockTimestamp = BigInt(event.block.timestamp);
  const blockNumber = BigInt(event.block.number);
  const txHash = event.transaction.hash;
  const userAddress = event.params.onBehalf; // Deposit goes to onBehalf
  const assets = event.params.assets;
  const shares = event.params.shares;
  
  // Get vault for share price
  let vault = await getVault(context, vaultAddress);
  let sharePrice = vault ? vault.sharePrice : INITIAL_SHARE_PRICE;
  
  // Get or create user
  await getOrCreateUser(context, userAddress, blockTimestamp, blockNumber);
  
  // Get or create position
  let position = await getOrCreatePosition(
    context,
    userAddress,
    vaultAddress,
    blockTimestamp,
    blockNumber,
    txHash
  );
  
  // Update position - only track deposit metadata, NOT share balance
  // Share balance and costBasis are updated by the accompanying Transfer event from 0x0
  const updatedPosition: UserVaultPosition = {
    ...position,
    // shares: NOT updated here - handled by Transfer handler
    // costBasis: NOT updated here - handled by Transfer handler
    totalDeposited: position.totalDeposited + assets,
    totalSharesMinted: position.totalSharesMinted + shares,
    lastUpdatedAt: blockTimestamp,
    lastUpdatedAtBlock: blockNumber,
    lastTransactionHash: txHash,
  };
  context.UserVaultPosition.set(updatedPosition);
  
  // Create user transaction
  const userTx: UserTransaction = {
    id: `${txHash}_${event.logIndex}`,
    user_id: userAddress.toLowerCase(),
    vault_id: vaultAddress.toLowerCase(),
    txType: "DEPOSIT" as TransactionTypeEnum,
    assets: assets,
    shares: shares,
    sharePrice: sharePrice,
    blockNumber: blockNumber,
    blockTimestamp: blockTimestamp,
    transactionHash: txHash,
    logIndex: event.logIndex,
  };
  context.UserTransaction.set(userTx);
  
  // Store the event
  const entity: VaultV2_Deposit = {
    id: generateEventId(event.chainId, blockNumber, event.logIndex),
    sender: event.params.sender,
    onBehalf: event.params.onBehalf,
    assets: assets,
    shares: shares,
    vault_id: vaultAddress.toLowerCase(),
    blockNumber: blockNumber,
    blockTimestamp: blockTimestamp,
    transactionHash: txHash,
    logIndex: event.logIndex,
  };
  context.VaultV2_Deposit.set(entity);
});

// Withdraw - Track withdrawal metadata only (share balance is handled by Transfer handler)
VaultV2.Withdraw.handler(async ({ event, context }) => {
  const vaultAddress = event.srcAddress;
  const blockTimestamp = BigInt(event.block.timestamp);
  const blockNumber = BigInt(event.block.number);
  const txHash = event.transaction.hash;
  const userAddress = event.params.onBehalf; // Withdrawal is from onBehalf
  const assets = event.params.assets;
  const shares = event.params.shares;
  
  // Get vault for share price
  let vault = await getVault(context, vaultAddress);
  let sharePrice = vault ? vault.sharePrice : INITIAL_SHARE_PRICE;
  
  // Get or create user
  await getOrCreateUser(context, userAddress, blockTimestamp, blockNumber);
  
  // Get or create position
  let position = await getOrCreatePosition(
    context,
    userAddress,
    vaultAddress,
    blockTimestamp,
    blockNumber,
    txHash
  );
  
  // Calculate realized PnL (cost-basis adjusted)
  const realizedPnl = calculateRealizedPnl(shares, assets, position.avgEntryPrice);
  
  // Update position - only track withdrawal metadata, NOT share balance
  // Share balance and costBasis are updated by the accompanying Transfer event to 0x0
  const updatedPosition: UserVaultPosition = {
    ...position,
    // shares: NOT updated here - handled by Transfer handler
    // costBasis: NOT updated here - handled by Transfer handler
    totalWithdrawn: position.totalWithdrawn + assets,
    totalSharesBurned: position.totalSharesBurned + shares,
    realizedPnl: position.realizedPnl + realizedPnl,
    lastUpdatedAt: blockTimestamp,
    lastUpdatedAtBlock: blockNumber,
    lastTransactionHash: txHash,
  };
  context.UserVaultPosition.set(updatedPosition);
  
  // Create user transaction
  const userTx: UserTransaction = {
    id: `${txHash}_${event.logIndex}`,
    user_id: userAddress.toLowerCase(),
    vault_id: vaultAddress.toLowerCase(),
    txType: "WITHDRAW" as TransactionTypeEnum,
    assets: assets,
    shares: shares,
    sharePrice: sharePrice,
    blockNumber: blockNumber,
    blockTimestamp: blockTimestamp,
    transactionHash: txHash,
    logIndex: event.logIndex,
  };
  context.UserTransaction.set(userTx);
  
  // Store the event
  const entity: VaultV2_Withdraw = {
    id: generateEventId(event.chainId, blockNumber, event.logIndex),
    sender: event.params.sender,
    receiver: event.params.receiver,
    onBehalf: event.params.onBehalf,
    assets: assets,
    shares: shares,
    vault_id: vaultAddress.toLowerCase(),
    blockNumber: blockNumber,
    blockTimestamp: blockTimestamp,
    transactionHash: txHash,
    logIndex: event.logIndex,
  };
  context.VaultV2_Withdraw.set(entity);
});

// Transfer - Handle ALL share transfers (mints, burns, and user-to-user)
// This is the ONLY handler that updates share balances
VaultV2.Transfer.handler(async ({ event, context }) => {
  const vaultAddress = event.srcAddress;
  const blockTimestamp = BigInt(event.block.timestamp);
  const blockNumber = BigInt(event.block.number);
  const txHash = event.transaction.hash;
  const fromAddress = event.params.from;
  const toAddress = event.params.to;
  const shares = event.params.shares;
  
  // Check if this is a mint or burn transfer
  const isMint = isZeroAddress(fromAddress); // Transfer from 0x0 = minting shares
  const isBurn = isZeroAddress(toAddress);   // Transfer to 0x0 = burning shares
  
  // Get vault for share price and totalSupply updates
  let vault = await getVault(context, vaultAddress);
  let sharePrice = vault ? vault.sharePrice : INITIAL_SHARE_PRICE;
  
  // Update vault totalSupply for mints and burns
  if (vault && (isMint || isBurn)) {
    const newTotalSupply = isMint 
      ? vault.totalSupply + shares 
      : vault.totalSupply - shares;
    
    const updatedVault: Vault = {
      ...vault,
      totalSupply: newTotalSupply,
      lastUpdatedAt: blockTimestamp,
      lastUpdatedAtBlock: blockNumber,
    };
    context.Vault.set(updatedVault);
  }
  
  // Handle sender side (burn or transfer out) - only if sender is not zero address
  if (!isMint) {
    await getOrCreateUser(context, fromAddress, blockTimestamp, blockNumber);
    
    let fromPosition = await getOrCreatePosition(
      context,
      fromAddress,
      vaultAddress,
      blockTimestamp,
      blockNumber,
      txHash
    );
    
    // For burns (withdrawals), realized PnL is calculated in Withdraw handler
    // For regular transfers, calculate realized PnL here
    let transferRealizedPnl = ZERO;
    if (!isBurn) {
      const assetsEquivalent = (shares * sharePrice) / WAD;
      transferRealizedPnl = calculateRealizedPnl(shares, assetsEquivalent, fromPosition.avgEntryPrice);
    }
    
    // Calculate new shares and cost basis
    const newShares = fromPosition.shares - shares;
    // costBasis = shares * avgEntryPrice / WAD (avgEntryPrice stays the same for sender)
    const newCostBasis = (newShares * fromPosition.avgEntryPrice) / WAD;
    // currentValue = shares * sharePrice / WAD
    const newCurrentValue = (newShares * sharePrice) / WAD;
    // unrealizedPnl = currentValue - costBasis
    const newUnrealizedPnl = newCurrentValue - newCostBasis;
    // totalPnl = realizedPnl + unrealizedPnl
    const newRealizedPnl = isBurn ? fromPosition.realizedPnl : fromPosition.realizedPnl + transferRealizedPnl;
    const newTotalPnl = newRealizedPnl + newUnrealizedPnl;
    
    const updatedFromPosition: UserVaultPosition = {
      ...fromPosition,
      shares: newShares,
      costBasis: newCostBasis,
      currentValue: newCurrentValue,
      realizedPnl: newRealizedPnl,
      unrealizedPnl: newUnrealizedPnl,
      totalPnl: newTotalPnl,
      lastUpdatedAt: blockTimestamp,
      lastUpdatedAtBlock: blockNumber,
      lastTransactionHash: txHash,
    };
    context.UserVaultPosition.set(updatedFromPosition);
    
    // Create TRANSFER_OUT transaction (only for user-to-user transfers, not burns)
    if (!isBurn) {
      const fromTx: UserTransaction = {
        id: `${txHash}_${event.logIndex}`,
        user_id: fromAddress.toLowerCase(),
        vault_id: vaultAddress.toLowerCase(),
        txType: "TRANSFER_OUT" as TransactionTypeEnum,
        assets: undefined,
        shares: shares,
        sharePrice: sharePrice,
        blockNumber: blockNumber,
        blockTimestamp: blockTimestamp,
        transactionHash: txHash,
        logIndex: event.logIndex,
      };
      context.UserTransaction.set(fromTx);
    }
  }
  
  // Handle receiver side (mint or transfer in) - only if receiver is not zero address
  if (!isBurn) {
    await getOrCreateUser(context, toAddress, blockTimestamp, blockNumber);
    
    let toPosition = await getOrCreatePosition(
      context,
      toAddress,
      vaultAddress,
      blockTimestamp,
      blockNumber,
      txHash
    );
    
    // Calculate new average entry price for receiver (for both mints and transfers)
    const newAvgEntryPrice = calculateNewAvgEntryPrice(
      toPosition.shares,
      toPosition.avgEntryPrice,
      shares,
      sharePrice
    );
    
    // Calculate new shares and cost basis
    const newShares = toPosition.shares + shares;
    // costBasis = shares * avgEntryPrice / WAD
    const newCostBasis = (newShares * newAvgEntryPrice) / WAD;
    // currentValue = shares * sharePrice / WAD
    const newCurrentValue = (newShares * sharePrice) / WAD;
    // unrealizedPnl = currentValue - costBasis
    const newUnrealizedPnl = newCurrentValue - newCostBasis;
    // totalPnl = realizedPnl + unrealizedPnl
    const newTotalPnl = toPosition.realizedPnl + newUnrealizedPnl;
    
    const updatedToPosition: UserVaultPosition = {
      ...toPosition,
      shares: newShares,
      avgEntryPrice: newAvgEntryPrice,
      costBasis: newCostBasis,
      currentValue: newCurrentValue,
      unrealizedPnl: newUnrealizedPnl,
      totalPnl: newTotalPnl,
      lastUpdatedAt: blockTimestamp,
      lastUpdatedAtBlock: blockNumber,
      lastTransactionHash: txHash,
    };
    context.UserVaultPosition.set(updatedToPosition);
    
    // Create TRANSFER_IN transaction (only for user-to-user transfers, not mints)
    if (!isMint) {
      const toTx: UserTransaction = {
        id: `${txHash}_${event.logIndex}_in`,
        user_id: toAddress.toLowerCase(),
        vault_id: vaultAddress.toLowerCase(),
        txType: "TRANSFER_IN" as TransactionTypeEnum,
        assets: undefined,
        shares: shares,
        sharePrice: sharePrice,
        blockNumber: blockNumber,
        blockTimestamp: blockTimestamp,
        transactionHash: txHash,
        logIndex: event.logIndex,
      };
      context.UserTransaction.set(toTx);
    }
  }
  
  // Store the event
  const entity: VaultV2_Transfer = {
    id: generateEventId(event.chainId, blockNumber, event.logIndex),
    from: fromAddress,
    to: toAddress,
    shares: shares,
    vault_id: vaultAddress.toLowerCase(),
    blockNumber: blockNumber,
    blockTimestamp: blockTimestamp,
    transactionHash: txHash,
    logIndex: event.logIndex,
  };
  context.VaultV2_Transfer.set(entity);
});

// ============================================
// AccrueInterest Handler - Updates vault state, creates snapshot
// ============================================

VaultV2.AccrueInterest.handler(async ({ event, context }) => {
  const vaultAddress = event.srcAddress;
  const blockTimestamp = BigInt(event.block.timestamp);
  const blockNumber = BigInt(event.block.number);
  const txHash = event.transaction.hash;
  const newTotalAssets = event.params.newTotalAssets;
  
  // Get vault
  let vault = await getVault(context, vaultAddress);
  
  if (vault) {
    // Calculate new share price
    const newSharePrice = calculateSharePrice(newTotalAssets, vault.totalSupply);
    
    // Update vault
    const updatedVault: Vault = {
      ...vault,
      totalAssets: newTotalAssets,
      sharePrice: newSharePrice,
      lastUpdatedAt: blockTimestamp,
      lastUpdatedAtBlock: blockNumber,
    };
    context.Vault.set(updatedVault);
    
    // Create snapshot
    const snapshot = createVaultSnapshot(
      vaultAddress,
      newTotalAssets,
      vault.totalSupply,
      newSharePrice,
      blockNumber,
      blockTimestamp,
      txHash,
      event.logIndex
    );
    context.VaultSnapshot.set(snapshot);
  }
  
  // Store the event
  const entity: VaultV2_AccrueInterest = {
    id: generateEventId(event.chainId, blockNumber, event.logIndex),
    previousTotalAssets: event.params.previousTotalAssets,
    newTotalAssets: newTotalAssets,
    performanceFeeShares: event.params.performanceFeeShares,
    managementFeeShares: event.params.managementFeeShares,
    vault_id: vaultAddress.toLowerCase(),
    blockNumber: blockNumber,
    blockTimestamp: blockTimestamp,
    transactionHash: txHash,
    logIndex: event.logIndex,
  };
  context.VaultV2_AccrueInterest.set(entity);
});

// ============================================
// Configuration Event Handlers - Update Vault entity
// ============================================

VaultV2.SetOwner.handler(async ({ event, context }) => {
  const vaultAddress = event.srcAddress;
  const blockTimestamp = BigInt(event.block.timestamp);
  const blockNumber = BigInt(event.block.number);
  const txHash = event.transaction.hash;
  
  let vault = await getVault(context, vaultAddress);
  if (vault) {
    const updatedVault: Vault = {
      ...vault,
      owner: event.params.newOwner.toLowerCase(),
      lastUpdatedAt: blockTimestamp,
      lastUpdatedAtBlock: blockNumber,
    };
    context.Vault.set(updatedVault);
  }
  
  const entity: VaultV2_SetOwner = {
    id: generateEventId(event.chainId, blockNumber, event.logIndex),
    newOwner: event.params.newOwner,
    vault_id: vaultAddress.toLowerCase(),
    blockNumber: blockNumber,
    blockTimestamp: blockTimestamp,
    transactionHash: txHash,
    logIndex: event.logIndex,
  };
  context.VaultV2_SetOwner.set(entity);
});

VaultV2.SetCurator.handler(async ({ event, context }) => {
  const vaultAddress = event.srcAddress;
  const blockTimestamp = BigInt(event.block.timestamp);
  const blockNumber = BigInt(event.block.number);
  const txHash = event.transaction.hash;
  
  let vault = await getVault(context, vaultAddress);
  if (vault) {
    const updatedVault: Vault = {
      ...vault,
      curator: event.params.newCurator.toLowerCase(),
      lastUpdatedAt: blockTimestamp,
      lastUpdatedAtBlock: blockNumber,
    };
    context.Vault.set(updatedVault);
  }
  
  const entity: VaultV2_SetCurator = {
    id: generateEventId(event.chainId, blockNumber, event.logIndex),
    newCurator: event.params.newCurator,
    vault_id: vaultAddress.toLowerCase(),
    blockNumber: blockNumber,
    blockTimestamp: blockTimestamp,
    transactionHash: txHash,
    logIndex: event.logIndex,
  };
  context.VaultV2_SetCurator.set(entity);
});

VaultV2.SetName.handler(async ({ event, context }) => {
  const vaultAddress = event.srcAddress;
  const blockTimestamp = BigInt(event.block.timestamp);
  const blockNumber = BigInt(event.block.number);
  const txHash = event.transaction.hash;
  
  let vault = await getVault(context, vaultAddress);
  if (vault) {
    const updatedVault: Vault = {
      ...vault,
      name: event.params.newName,
      lastUpdatedAt: blockTimestamp,
      lastUpdatedAtBlock: blockNumber,
    };
    context.Vault.set(updatedVault);
  }
  
  const entity: VaultV2_SetName = {
    id: generateEventId(event.chainId, blockNumber, event.logIndex),
    newName: event.params.newName,
    vault_id: vaultAddress.toLowerCase(),
    blockNumber: blockNumber,
    blockTimestamp: blockTimestamp,
    transactionHash: txHash,
    logIndex: event.logIndex,
  };
  context.VaultV2_SetName.set(entity);
});

VaultV2.SetSymbol.handler(async ({ event, context }) => {
  const vaultAddress = event.srcAddress;
  const blockTimestamp = BigInt(event.block.timestamp);
  const blockNumber = BigInt(event.block.number);
  const txHash = event.transaction.hash;
  
  let vault = await getVault(context, vaultAddress);
  if (vault) {
    const updatedVault: Vault = {
      ...vault,
      symbol: event.params.newSymbol,
      lastUpdatedAt: blockTimestamp,
      lastUpdatedAtBlock: blockNumber,
    };
    context.Vault.set(updatedVault);
  }
  
  const entity: VaultV2_SetSymbol = {
    id: generateEventId(event.chainId, blockNumber, event.logIndex),
    newSymbol: event.params.newSymbol,
    vault_id: vaultAddress.toLowerCase(),
    blockNumber: blockNumber,
    blockTimestamp: blockTimestamp,
    transactionHash: txHash,
    logIndex: event.logIndex,
  };
  context.VaultV2_SetSymbol.set(entity);
});

VaultV2.SetPerformanceFee.handler(async ({ event, context }) => {
  const vaultAddress = event.srcAddress;
  const blockTimestamp = BigInt(event.block.timestamp);
  const blockNumber = BigInt(event.block.number);
  const txHash = event.transaction.hash;
  
  let vault = await getVault(context, vaultAddress);
  if (vault) {
    const updatedVault: Vault = {
      ...vault,
      performanceFee: event.params.newPerformanceFee,
      lastUpdatedAt: blockTimestamp,
      lastUpdatedAtBlock: blockNumber,
    };
    context.Vault.set(updatedVault);
  }
  
  const entity: VaultV2_SetPerformanceFee = {
    id: generateEventId(event.chainId, blockNumber, event.logIndex),
    newPerformanceFee: event.params.newPerformanceFee,
    vault_id: vaultAddress.toLowerCase(),
    blockNumber: blockNumber,
    blockTimestamp: blockTimestamp,
    transactionHash: txHash,
    logIndex: event.logIndex,
  };
  context.VaultV2_SetPerformanceFee.set(entity);
});

VaultV2.SetPerformanceFeeRecipient.handler(async ({ event, context }) => {
  const vaultAddress = event.srcAddress;
  const blockTimestamp = BigInt(event.block.timestamp);
  const blockNumber = BigInt(event.block.number);
  const txHash = event.transaction.hash;
  
  let vault = await getVault(context, vaultAddress);
  if (vault) {
    const updatedVault: Vault = {
      ...vault,
      performanceFeeRecipient: event.params.newPerformanceFeeRecipient.toLowerCase(),
      lastUpdatedAt: blockTimestamp,
      lastUpdatedAtBlock: blockNumber,
    };
    context.Vault.set(updatedVault);
  }
  
  const entity: VaultV2_SetPerformanceFeeRecipient = {
    id: generateEventId(event.chainId, blockNumber, event.logIndex),
    newPerformanceFeeRecipient: event.params.newPerformanceFeeRecipient,
    vault_id: vaultAddress.toLowerCase(),
    blockNumber: blockNumber,
    blockTimestamp: blockTimestamp,
    transactionHash: txHash,
    logIndex: event.logIndex,
  };
  context.VaultV2_SetPerformanceFeeRecipient.set(entity);
});

VaultV2.SetManagementFee.handler(async ({ event, context }) => {
  const vaultAddress = event.srcAddress;
  const blockTimestamp = BigInt(event.block.timestamp);
  const blockNumber = BigInt(event.block.number);
  const txHash = event.transaction.hash;
  
  let vault = await getVault(context, vaultAddress);
  if (vault) {
    const updatedVault: Vault = {
      ...vault,
      managementFee: event.params.newManagementFee,
      lastUpdatedAt: blockTimestamp,
      lastUpdatedAtBlock: blockNumber,
    };
    context.Vault.set(updatedVault);
  }
  
  const entity: VaultV2_SetManagementFee = {
    id: generateEventId(event.chainId, blockNumber, event.logIndex),
    newManagementFee: event.params.newManagementFee,
    vault_id: vaultAddress.toLowerCase(),
    blockNumber: blockNumber,
    blockTimestamp: blockTimestamp,
    transactionHash: txHash,
    logIndex: event.logIndex,
  };
  context.VaultV2_SetManagementFee.set(entity);
});

VaultV2.SetManagementFeeRecipient.handler(async ({ event, context }) => {
  const vaultAddress = event.srcAddress;
  const blockTimestamp = BigInt(event.block.timestamp);
  const blockNumber = BigInt(event.block.number);
  const txHash = event.transaction.hash;
  
  let vault = await getVault(context, vaultAddress);
  if (vault) {
    const updatedVault: Vault = {
      ...vault,
      managementFeeRecipient: event.params.newManagementFeeRecipient.toLowerCase(),
      lastUpdatedAt: blockTimestamp,
      lastUpdatedAtBlock: blockNumber,
    };
    context.Vault.set(updatedVault);
  }
  
  const entity: VaultV2_SetManagementFeeRecipient = {
    id: generateEventId(event.chainId, blockNumber, event.logIndex),
    newManagementFeeRecipient: event.params.newManagementFeeRecipient,
    vault_id: vaultAddress.toLowerCase(),
    blockNumber: blockNumber,
    blockTimestamp: blockTimestamp,
    transactionHash: txHash,
    logIndex: event.logIndex,
  };
  context.VaultV2_SetManagementFeeRecipient.set(entity);
});

// ============================================
// Other Event Handlers with Metadata
// ============================================

VaultV2.Abdicate.handler(async ({ event, context }) => {
  const vaultAddress = event.srcAddress;
  const blockTimestamp = BigInt(event.block.timestamp);
  const blockNumber = BigInt(event.block.number);
  const txHash = event.transaction.hash;
  
  const entity: VaultV2_Abdicate = {
    id: generateEventId(event.chainId, blockNumber, event.logIndex),
    selector: event.params.selector,
    vault_id: vaultAddress.toLowerCase(),
    blockNumber: blockNumber,
    blockTimestamp: blockTimestamp,
    transactionHash: txHash,
    logIndex: event.logIndex,
  };
  context.VaultV2_Abdicate.set(entity);
});

VaultV2.Accept.handler(async ({ event, context }) => {
  const vaultAddress = event.srcAddress;
  const blockTimestamp = BigInt(event.block.timestamp);
  const blockNumber = BigInt(event.block.number);
  const txHash = event.transaction.hash;
  
  const entity: VaultV2_Accept = {
    id: generateEventId(event.chainId, blockNumber, event.logIndex),
    selector: event.params.selector,
    data: event.params.data,
    vault_id: vaultAddress.toLowerCase(),
    blockNumber: blockNumber,
    blockTimestamp: blockTimestamp,
    transactionHash: txHash,
    logIndex: event.logIndex,
  };
  context.VaultV2_Accept.set(entity);
});

VaultV2.AddAdapter.handler(async ({ event, context }) => {
  const vaultAddress = event.srcAddress;
  const blockTimestamp = BigInt(event.block.timestamp);
  const blockNumber = BigInt(event.block.number);
  const txHash = event.transaction.hash;
  
  const entity: VaultV2_AddAdapter = {
    id: generateEventId(event.chainId, blockNumber, event.logIndex),
    account: event.params.account,
    vault_id: vaultAddress.toLowerCase(),
    blockNumber: blockNumber,
    blockTimestamp: blockTimestamp,
    transactionHash: txHash,
    logIndex: event.logIndex,
  };
  context.VaultV2_AddAdapter.set(entity);
});

VaultV2.Allocate.handler(async ({ event, context }) => {
  const vaultAddress = event.srcAddress;
  const blockTimestamp = BigInt(event.block.timestamp);
  const blockNumber = BigInt(event.block.number);
  const txHash = event.transaction.hash;
  
  const entity: VaultV2_Allocate = {
    id: generateEventId(event.chainId, blockNumber, event.logIndex),
    sender: event.params.sender,
    adapter: event.params.adapter,
    assets: event.params.assets,
    ids: event.params.ids,
    change: event.params.change,
    vault_id: vaultAddress.toLowerCase(),
    blockNumber: blockNumber,
    blockTimestamp: blockTimestamp,
    transactionHash: txHash,
    logIndex: event.logIndex,
  };
  context.VaultV2_Allocate.set(entity);
});

VaultV2.AllowanceUpdatedByTransferFrom.handler(async ({ event, context }) => {
  const vaultAddress = event.srcAddress;
  const blockTimestamp = BigInt(event.block.timestamp);
  const blockNumber = BigInt(event.block.number);
  const txHash = event.transaction.hash;
  
  const entity: VaultV2_AllowanceUpdatedByTransferFrom = {
    id: generateEventId(event.chainId, blockNumber, event.logIndex),
    owner: event.params.owner,
    spender: event.params.spender,
    shares: event.params.shares,
    vault_id: vaultAddress.toLowerCase(),
    blockNumber: blockNumber,
    blockTimestamp: blockTimestamp,
    transactionHash: txHash,
    logIndex: event.logIndex,
  };
  context.VaultV2_AllowanceUpdatedByTransferFrom.set(entity);
});

VaultV2.Approval.handler(async ({ event, context }) => {
  const vaultAddress = event.srcAddress;
  const blockTimestamp = BigInt(event.block.timestamp);
  const blockNumber = BigInt(event.block.number);
  const txHash = event.transaction.hash;
  
  const entity: VaultV2_Approval = {
    id: generateEventId(event.chainId, blockNumber, event.logIndex),
    owner: event.params.owner,
    spender: event.params.spender,
    shares: event.params.shares,
    vault_id: vaultAddress.toLowerCase(),
    blockNumber: blockNumber,
    blockTimestamp: blockTimestamp,
    transactionHash: txHash,
    logIndex: event.logIndex,
  };
  context.VaultV2_Approval.set(entity);
});

VaultV2.Deallocate.handler(async ({ event, context }) => {
  const vaultAddress = event.srcAddress;
  const blockTimestamp = BigInt(event.block.timestamp);
  const blockNumber = BigInt(event.block.number);
  const txHash = event.transaction.hash;
  
  const entity: VaultV2_Deallocate = {
    id: generateEventId(event.chainId, blockNumber, event.logIndex),
    sender: event.params.sender,
    adapter: event.params.adapter,
    assets: event.params.assets,
    ids: event.params.ids,
    change: event.params.change,
    vault_id: vaultAddress.toLowerCase(),
    blockNumber: blockNumber,
    blockTimestamp: blockTimestamp,
    transactionHash: txHash,
    logIndex: event.logIndex,
  };
  context.VaultV2_Deallocate.set(entity);
});

VaultV2.DecreaseAbsoluteCap.handler(async ({ event, context }) => {
  const vaultAddress = event.srcAddress;
  const blockTimestamp = BigInt(event.block.timestamp);
  const blockNumber = BigInt(event.block.number);
  const txHash = event.transaction.hash;
  
  const entity: VaultV2_DecreaseAbsoluteCap = {
    id: generateEventId(event.chainId, blockNumber, event.logIndex),
    sender: event.params.sender,
    event_id: event.params.id,
    idData: event.params.idData,
    newAbsoluteCap: event.params.newAbsoluteCap,
    vault_id: vaultAddress.toLowerCase(),
    blockNumber: blockNumber,
    blockTimestamp: blockTimestamp,
    transactionHash: txHash,
    logIndex: event.logIndex,
  };
  context.VaultV2_DecreaseAbsoluteCap.set(entity);
});

VaultV2.DecreaseRelativeCap.handler(async ({ event, context }) => {
  const vaultAddress = event.srcAddress;
  const blockTimestamp = BigInt(event.block.timestamp);
  const blockNumber = BigInt(event.block.number);
  const txHash = event.transaction.hash;
  
  const entity: VaultV2_DecreaseRelativeCap = {
    id: generateEventId(event.chainId, blockNumber, event.logIndex),
    sender: event.params.sender,
    event_id: event.params.id,
    idData: event.params.idData,
    newRelativeCap: event.params.newRelativeCap,
    vault_id: vaultAddress.toLowerCase(),
    blockNumber: blockNumber,
    blockTimestamp: blockTimestamp,
    transactionHash: txHash,
    logIndex: event.logIndex,
  };
  context.VaultV2_DecreaseRelativeCap.set(entity);
});

VaultV2.DecreaseTimelock.handler(async ({ event, context }) => {
  const vaultAddress = event.srcAddress;
  const blockTimestamp = BigInt(event.block.timestamp);
  const blockNumber = BigInt(event.block.number);
  const txHash = event.transaction.hash;
  
  const entity: VaultV2_DecreaseTimelock = {
    id: generateEventId(event.chainId, blockNumber, event.logIndex),
    selector: event.params.selector,
    newDuration: event.params.newDuration,
    vault_id: vaultAddress.toLowerCase(),
    blockNumber: blockNumber,
    blockTimestamp: blockTimestamp,
    transactionHash: txHash,
    logIndex: event.logIndex,
  };
  context.VaultV2_DecreaseTimelock.set(entity);
});

VaultV2.ForceDeallocate.handler(async ({ event, context }) => {
  const vaultAddress = event.srcAddress;
  const blockTimestamp = BigInt(event.block.timestamp);
  const blockNumber = BigInt(event.block.number);
  const txHash = event.transaction.hash;
  
  const entity: VaultV2_ForceDeallocate = {
    id: generateEventId(event.chainId, blockNumber, event.logIndex),
    sender: event.params.sender,
    adapter: event.params.adapter,
    assets: event.params.assets,
    onBehalf: event.params.onBehalf,
    ids: event.params.ids,
    penaltyAssets: event.params.penaltyAssets,
    vault_id: vaultAddress.toLowerCase(),
    blockNumber: blockNumber,
    blockTimestamp: blockTimestamp,
    transactionHash: txHash,
    logIndex: event.logIndex,
  };
  context.VaultV2_ForceDeallocate.set(entity);
});

VaultV2.IncreaseAbsoluteCap.handler(async ({ event, context }) => {
  const vaultAddress = event.srcAddress;
  const blockTimestamp = BigInt(event.block.timestamp);
  const blockNumber = BigInt(event.block.number);
  const txHash = event.transaction.hash;
  
  const entity: VaultV2_IncreaseAbsoluteCap = {
    id: generateEventId(event.chainId, blockNumber, event.logIndex),
    event_id: event.params.id,
    idData: event.params.idData,
    newAbsoluteCap: event.params.newAbsoluteCap,
    vault_id: vaultAddress.toLowerCase(),
    blockNumber: blockNumber,
    blockTimestamp: blockTimestamp,
    transactionHash: txHash,
    logIndex: event.logIndex,
  };
  context.VaultV2_IncreaseAbsoluteCap.set(entity);
});

VaultV2.IncreaseRelativeCap.handler(async ({ event, context }) => {
  const vaultAddress = event.srcAddress;
  const blockTimestamp = BigInt(event.block.timestamp);
  const blockNumber = BigInt(event.block.number);
  const txHash = event.transaction.hash;
  
  const entity: VaultV2_IncreaseRelativeCap = {
    id: generateEventId(event.chainId, blockNumber, event.logIndex),
    event_id: event.params.id,
    idData: event.params.idData,
    newRelativeCap: event.params.newRelativeCap,
    vault_id: vaultAddress.toLowerCase(),
    blockNumber: blockNumber,
    blockTimestamp: blockTimestamp,
    transactionHash: txHash,
    logIndex: event.logIndex,
  };
  context.VaultV2_IncreaseRelativeCap.set(entity);
});

VaultV2.IncreaseTimelock.handler(async ({ event, context }) => {
  const vaultAddress = event.srcAddress;
  const blockTimestamp = BigInt(event.block.timestamp);
  const blockNumber = BigInt(event.block.number);
  const txHash = event.transaction.hash;
  
  const entity: VaultV2_IncreaseTimelock = {
    id: generateEventId(event.chainId, blockNumber, event.logIndex),
    selector: event.params.selector,
    newDuration: event.params.newDuration,
    vault_id: vaultAddress.toLowerCase(),
    blockNumber: blockNumber,
    blockTimestamp: blockTimestamp,
    transactionHash: txHash,
    logIndex: event.logIndex,
  };
  context.VaultV2_IncreaseTimelock.set(entity);
});

VaultV2.Permit.handler(async ({ event, context }) => {
  const vaultAddress = event.srcAddress;
  const blockTimestamp = BigInt(event.block.timestamp);
  const blockNumber = BigInt(event.block.number);
  const txHash = event.transaction.hash;
  
  const entity: VaultV2_Permit = {
    id: generateEventId(event.chainId, blockNumber, event.logIndex),
    owner: event.params.owner,
    spender: event.params.spender,
    shares: event.params.shares,
    nonce: event.params.nonce,
    deadline: event.params.deadline,
    vault_id: vaultAddress.toLowerCase(),
    blockNumber: blockNumber,
    blockTimestamp: blockTimestamp,
    transactionHash: txHash,
    logIndex: event.logIndex,
  };
  context.VaultV2_Permit.set(entity);
});

VaultV2.RemoveAdapter.handler(async ({ event, context }) => {
  const vaultAddress = event.srcAddress;
  const blockTimestamp = BigInt(event.block.timestamp);
  const blockNumber = BigInt(event.block.number);
  const txHash = event.transaction.hash;
  
  const entity: VaultV2_RemoveAdapter = {
    id: generateEventId(event.chainId, blockNumber, event.logIndex),
    account: event.params.account,
    vault_id: vaultAddress.toLowerCase(),
    blockNumber: blockNumber,
    blockTimestamp: blockTimestamp,
    transactionHash: txHash,
    logIndex: event.logIndex,
  };
  context.VaultV2_RemoveAdapter.set(entity);
});

VaultV2.Revoke.handler(async ({ event, context }) => {
  const vaultAddress = event.srcAddress;
  const blockTimestamp = BigInt(event.block.timestamp);
  const blockNumber = BigInt(event.block.number);
  const txHash = event.transaction.hash;
  
  const entity: VaultV2_Revoke = {
    id: generateEventId(event.chainId, blockNumber, event.logIndex),
    sender: event.params.sender,
    selector: event.params.selector,
    data: event.params.data,
    vault_id: vaultAddress.toLowerCase(),
    blockNumber: blockNumber,
    blockTimestamp: blockTimestamp,
    transactionHash: txHash,
    logIndex: event.logIndex,
  };
  context.VaultV2_Revoke.set(entity);
});

VaultV2.SetAdapterRegistry.handler(async ({ event, context }) => {
  const vaultAddress = event.srcAddress;
  const blockTimestamp = BigInt(event.block.timestamp);
  const blockNumber = BigInt(event.block.number);
  const txHash = event.transaction.hash;
  
  const entity: VaultV2_SetAdapterRegistry = {
    id: generateEventId(event.chainId, blockNumber, event.logIndex),
    newAdapterRegistry: event.params.newAdapterRegistry,
    vault_id: vaultAddress.toLowerCase(),
    blockNumber: blockNumber,
    blockTimestamp: blockTimestamp,
    transactionHash: txHash,
    logIndex: event.logIndex,
  };
  context.VaultV2_SetAdapterRegistry.set(entity);
});

VaultV2.SetForceDeallocatePenalty.handler(async ({ event, context }) => {
  const vaultAddress = event.srcAddress;
  const blockTimestamp = BigInt(event.block.timestamp);
  const blockNumber = BigInt(event.block.number);
  const txHash = event.transaction.hash;
  
  const entity: VaultV2_SetForceDeallocatePenalty = {
    id: generateEventId(event.chainId, blockNumber, event.logIndex),
    adapter: event.params.adapter,
    forceDeallocatePenalty: event.params.forceDeallocatePenalty,
    vault_id: vaultAddress.toLowerCase(),
    blockNumber: blockNumber,
    blockTimestamp: blockTimestamp,
    transactionHash: txHash,
    logIndex: event.logIndex,
  };
  context.VaultV2_SetForceDeallocatePenalty.set(entity);
});

VaultV2.SetIsAllocator.handler(async ({ event, context }) => {
  const vaultAddress = event.srcAddress;
  const blockTimestamp = BigInt(event.block.timestamp);
  const blockNumber = BigInt(event.block.number);
  const txHash = event.transaction.hash;
  
  const entity: VaultV2_SetIsAllocator = {
    id: generateEventId(event.chainId, blockNumber, event.logIndex),
    account: event.params.account,
    newIsAllocator: event.params.newIsAllocator,
    vault_id: vaultAddress.toLowerCase(),
    blockNumber: blockNumber,
    blockTimestamp: blockTimestamp,
    transactionHash: txHash,
    logIndex: event.logIndex,
  };
  context.VaultV2_SetIsAllocator.set(entity);
});

VaultV2.SetIsSentinel.handler(async ({ event, context }) => {
  const vaultAddress = event.srcAddress;
  const blockTimestamp = BigInt(event.block.timestamp);
  const blockNumber = BigInt(event.block.number);
  const txHash = event.transaction.hash;
  
  const entity: VaultV2_SetIsSentinel = {
    id: generateEventId(event.chainId, blockNumber, event.logIndex),
    account: event.params.account,
    newIsSentinel: event.params.newIsSentinel,
    vault_id: vaultAddress.toLowerCase(),
    blockNumber: blockNumber,
    blockTimestamp: blockTimestamp,
    transactionHash: txHash,
    logIndex: event.logIndex,
  };
  context.VaultV2_SetIsSentinel.set(entity);
});

VaultV2.SetLiquidityAdapterAndData.handler(async ({ event, context }) => {
  const vaultAddress = event.srcAddress;
  const blockTimestamp = BigInt(event.block.timestamp);
  const blockNumber = BigInt(event.block.number);
  const txHash = event.transaction.hash;
  
  const entity: VaultV2_SetLiquidityAdapterAndData = {
    id: generateEventId(event.chainId, blockNumber, event.logIndex),
    sender: event.params.sender,
    newLiquidityAdapter: event.params.newLiquidityAdapter,
    newLiquidityData: event.params.newLiquidityData,
    vault_id: vaultAddress.toLowerCase(),
    blockNumber: blockNumber,
    blockTimestamp: blockTimestamp,
    transactionHash: txHash,
    logIndex: event.logIndex,
  };
  context.VaultV2_SetLiquidityAdapterAndData.set(entity);
});

VaultV2.SetMaxRate.handler(async ({ event, context }) => {
  const vaultAddress = event.srcAddress;
  const blockTimestamp = BigInt(event.block.timestamp);
  const blockNumber = BigInt(event.block.number);
  const txHash = event.transaction.hash;
  
  const entity: VaultV2_SetMaxRate = {
    id: generateEventId(event.chainId, blockNumber, event.logIndex),
    newMaxRate: event.params.newMaxRate,
    vault_id: vaultAddress.toLowerCase(),
    blockNumber: blockNumber,
    blockTimestamp: blockTimestamp,
    transactionHash: txHash,
    logIndex: event.logIndex,
  };
  context.VaultV2_SetMaxRate.set(entity);
});

VaultV2.SetReceiveAssetsGate.handler(async ({ event, context }) => {
  const vaultAddress = event.srcAddress;
  const blockTimestamp = BigInt(event.block.timestamp);
  const blockNumber = BigInt(event.block.number);
  const txHash = event.transaction.hash;
  
  const entity: VaultV2_SetReceiveAssetsGate = {
    id: generateEventId(event.chainId, blockNumber, event.logIndex),
    newReceiveAssetsGate: event.params.newReceiveAssetsGate,
    vault_id: vaultAddress.toLowerCase(),
    blockNumber: blockNumber,
    blockTimestamp: blockTimestamp,
    transactionHash: txHash,
    logIndex: event.logIndex,
  };
  context.VaultV2_SetReceiveAssetsGate.set(entity);
});

VaultV2.SetReceiveSharesGate.handler(async ({ event, context }) => {
  const vaultAddress = event.srcAddress;
  const blockTimestamp = BigInt(event.block.timestamp);
  const blockNumber = BigInt(event.block.number);
  const txHash = event.transaction.hash;
  
  const entity: VaultV2_SetReceiveSharesGate = {
    id: generateEventId(event.chainId, blockNumber, event.logIndex),
    newReceiveSharesGate: event.params.newReceiveSharesGate,
    vault_id: vaultAddress.toLowerCase(),
    blockNumber: blockNumber,
    blockTimestamp: blockTimestamp,
    transactionHash: txHash,
    logIndex: event.logIndex,
  };
  context.VaultV2_SetReceiveSharesGate.set(entity);
});

VaultV2.SetSendAssetsGate.handler(async ({ event, context }) => {
  const vaultAddress = event.srcAddress;
  const blockTimestamp = BigInt(event.block.timestamp);
  const blockNumber = BigInt(event.block.number);
  const txHash = event.transaction.hash;
  
  const entity: VaultV2_SetSendAssetsGate = {
    id: generateEventId(event.chainId, blockNumber, event.logIndex),
    newSendAssetsGate: event.params.newSendAssetsGate,
    vault_id: vaultAddress.toLowerCase(),
    blockNumber: blockNumber,
    blockTimestamp: blockTimestamp,
    transactionHash: txHash,
    logIndex: event.logIndex,
  };
  context.VaultV2_SetSendAssetsGate.set(entity);
});

VaultV2.SetSendSharesGate.handler(async ({ event, context }) => {
  const vaultAddress = event.srcAddress;
  const blockTimestamp = BigInt(event.block.timestamp);
  const blockNumber = BigInt(event.block.number);
  const txHash = event.transaction.hash;
  
  const entity: VaultV2_SetSendSharesGate = {
    id: generateEventId(event.chainId, blockNumber, event.logIndex),
    newSendSharesGate: event.params.newSendSharesGate,
    vault_id: vaultAddress.toLowerCase(),
    blockNumber: blockNumber,
    blockTimestamp: blockTimestamp,
    transactionHash: txHash,
    logIndex: event.logIndex,
  };
  context.VaultV2_SetSendSharesGate.set(entity);
});

VaultV2.Submit.handler(async ({ event, context }) => {
  const vaultAddress = event.srcAddress;
  const blockTimestamp = BigInt(event.block.timestamp);
  const blockNumber = BigInt(event.block.number);
  const txHash = event.transaction.hash;
  
  const entity: VaultV2_Submit = {
    id: generateEventId(event.chainId, blockNumber, event.logIndex),
    selector: event.params.selector,
    data: event.params.data,
    executableAt: event.params.executableAt,
    vault_id: vaultAddress.toLowerCase(),
    blockNumber: blockNumber,
    blockTimestamp: blockTimestamp,
    transactionHash: txHash,
    logIndex: event.logIndex,
  };
  context.VaultV2_Submit.set(entity);
});

// ============================================
// ZeroXMorphoAdapterFactory Event Handlers
// ============================================

/**
 * Create0xMorphoAdapter - New adapter created by factory
 */
ZeroXMorphoAdapterFactory.Create0xMorphoAdapter.handler(async ({ event, context }) => {
  const factoryAddress = event.srcAddress;
  const parentVault = event.params.parentVault;
  const orderbook = event.params.orderbook;
  const org = event.params.org;
  const adapterAddress = event.params.adapter;
  const blockNumber = BigInt(event.block.number);
  const blockTimestamp = BigInt(event.block.timestamp);
  const txHash = event.transaction.hash;
  const logIndex = event.logIndex;

  // Get or create factory entity
  let factory = await context.AdapterFactory.get(factoryAddress.toLowerCase());
  if (!factory) {
    factory = createAdapterFactory(factoryAddress, "", "", blockTimestamp);
  }
  
  const updatedFactory: AdapterFactory = {
    ...factory,
    adapterCount: factory.adapterCount + 1,
    lastUpdatedAt: blockTimestamp,
  };
  context.AdapterFactory.set(updatedFactory);

  // Create adapter entity
  const adapter = createAdapter(
    adapterAddress,
    parentVault,
    factoryAddress,
    orderbook,
    org,
    blockTimestamp
  );
  context.Adapter.set(adapter);

  // Create unified transaction
  const vaultTx = createVaultTransaction(
    txHash,
    logIndex,
    factoryAddress, // Factory is the "user" creating the adapter
    factoryAddress,
    ADAPTER_TX_TYPE.ADAPTER_CREATED,
    blockTimestamp,
    blockNumber,
    {
      vault_id: parentVault,
      adapter_id: adapterAddress,
    }
  );
  context.VaultTransaction.set(vaultTx);

  // Store raw event
  const rawEvent = createRawCreate0xMorphoAdapter(
    txHash,
    logIndex,
    parentVault,
    orderbook,
    org,
    adapterAddress,
    blockNumber,
    blockTimestamp
  );
  context.ZeroXMorphoAdapterFactory_Create0xMorphoAdapter.set(rawEvent);
});

/**
 * ImplementationUpdated - Factory implementation changed
 */
ZeroXMorphoAdapterFactory.ImplementationUpdated.handler(async ({ event, context }) => {
  const factoryAddress = event.srcAddress;
  const oldImplementation = event.params.oldImplementation;
  const newImplementation = event.params.newImplementation;
  const blockNumber = BigInt(event.block.number);
  const blockTimestamp = BigInt(event.block.timestamp);
  const txHash = event.transaction.hash;
  const logIndex = event.logIndex;

  // Update factory entity
  let factory = await context.AdapterFactory.get(factoryAddress.toLowerCase());
  if (!factory) {
    factory = createAdapterFactory(factoryAddress, newImplementation, "", blockTimestamp);
  }
  
  const updatedFactory: AdapterFactory = {
    ...factory,
    implementation: newImplementation.toLowerCase(),
    lastUpdatedAt: blockTimestamp,
  };
  context.AdapterFactory.set(updatedFactory);

  // Store raw event
  const rawEvent = createRawImplementationUpdated(
    txHash,
    logIndex,
    oldImplementation,
    newImplementation,
    blockNumber,
    blockTimestamp
  );
  context.ZeroXMorphoAdapterFactory_ImplementationUpdated.set(rawEvent);
});

/**
 * OwnershipTransferred - Factory ownership changed
 */
ZeroXMorphoAdapterFactory.OwnershipTransferred.handler(async ({ event, context }) => {
  const factoryAddress = event.srcAddress;
  const previousOwner = event.params.previousOwner;
  const newOwner = event.params.newOwner;
  const blockNumber = BigInt(event.block.number);
  const blockTimestamp = BigInt(event.block.timestamp);
  const txHash = event.transaction.hash;
  const logIndex = event.logIndex;

  // Update factory entity
  let factory = await context.AdapterFactory.get(factoryAddress.toLowerCase());
  if (!factory) {
    factory = createAdapterFactory(factoryAddress, "", newOwner, blockTimestamp);
  }
  
  const updatedFactory: AdapterFactory = {
    ...factory,
    owner: newOwner.toLowerCase(),
    lastUpdatedAt: blockTimestamp,
  };
  context.AdapterFactory.set(updatedFactory);

  // Store raw event
  const rawEvent = createRawOwnershipTransferred(
    txHash,
    logIndex,
    previousOwner,
    newOwner,
    blockNumber,
    blockTimestamp
  );
  context.ZeroXMorphoAdapterFactory_OwnershipTransferred.set(rawEvent);
});

// ============================================
// ZeroXMorphoAdapter Event Handlers
// ============================================

/**
 * AssetsAllocated - Assets allocated from vault to adapter
 */
ZeroXMorphoAdapter.AssetsAllocated.handler(async ({ event, context }) => {
  const adapterAddress = event.srcAddress;
  const assets = event.params.assets;
  const totalIdleAssets = event.params.totalIdleAssets;
  const blockNumber = BigInt(event.block.number);
  const blockTimestamp = BigInt(event.block.timestamp);
  const txHash = event.transaction.hash;
  const logIndex = event.logIndex;

  // Get adapter entity
  let adapter = await context.Adapter.get(adapterAddress.toLowerCase());
  
  if (adapter) {
    const newTotalAllocated = adapter.totalAllocated + assets;
    const updatedAdapter: Adapter = {
      ...adapter,
      totalAllocated: newTotalAllocated,
      currentIdleAssets: calculateIdleAssets({
        ...adapter,
        totalAllocated: newTotalAllocated,
      }),
      allocationCount: adapter.allocationCount + 1,
      lastUpdatedAt: blockTimestamp,
    };
    context.Adapter.set(updatedAdapter);

    // Create unified transaction
    const vaultTx = createVaultTransaction(
      txHash,
      logIndex,
      adapterAddress,
      adapterAddress,
      ADAPTER_TX_TYPE.ASSETS_ALLOCATED,
      blockTimestamp,
      blockNumber,
      {
        assets: assets,
        vault_id: adapter.vault_id,
        adapter_id: adapterAddress,
      }
    );
    context.VaultTransaction.set(vaultTx);
  }

  // Store raw event
  const rawEvent = createRawAssetsAllocated(
    txHash,
    logIndex,
    adapterAddress,
    assets,
    totalIdleAssets,
    blockNumber,
    blockTimestamp
  );
  context.ZeroXMorphoAdapter_AssetsAllocated.set(rawEvent);
});

/**
 * AssetsDeallocated - Assets deallocated from adapter to vault
 */
ZeroXMorphoAdapter.AssetsDeallocated.handler(async ({ event, context }) => {
  const adapterAddress = event.srcAddress;
  const assets = event.params.assets;
  const blockNumber = BigInt(event.block.number);
  const blockTimestamp = BigInt(event.block.timestamp);
  const txHash = event.transaction.hash;
  const logIndex = event.logIndex;

  // Get adapter entity
  let adapter = await context.Adapter.get(adapterAddress.toLowerCase());
  
  if (adapter) {
    const newTotalDeallocated = adapter.totalDeallocated + assets;
    const updatedAdapter: Adapter = {
      ...adapter,
      totalDeallocated: newTotalDeallocated,
      currentIdleAssets: calculateIdleAssets({
        ...adapter,
        totalDeallocated: newTotalDeallocated,
      }),
      deallocationCount: adapter.deallocationCount + 1,
      lastUpdatedAt: blockTimestamp,
    };
    context.Adapter.set(updatedAdapter);

    // Create unified transaction
    const vaultTx = createVaultTransaction(
      txHash,
      logIndex,
      adapterAddress,
      adapterAddress,
      ADAPTER_TX_TYPE.ASSETS_DEALLOCATED,
      blockTimestamp,
      blockNumber,
      {
        assets: assets,
        vault_id: adapter.vault_id,
        adapter_id: adapterAddress,
      }
    );
    context.VaultTransaction.set(vaultTx);
  }

  // Store raw event
  const rawEvent = createRawAssetsDeallocated(
    txHash,
    logIndex,
    adapterAddress,
    assets,
    blockNumber,
    blockTimestamp
  );
  context.ZeroXMorphoAdapter_AssetsDeallocated.set(rawEvent);
});

/**
 * InvestmentExecuted - USDC converted to RWA tokens
 */
ZeroXMorphoAdapter.InvestmentExecuted.handler(async ({ event, context }) => {
  const adapterAddress = event.srcAddress;
  const vault = event.params.vault;
  const usdcAmount = event.params.usdcAmount;
  const rwaReceived = event.params.rwaReceived;
  const executionPrice = BigInt(event.params.executionPrice);
  const oraclePrice = BigInt(event.params.oraclePrice);
  const timestamp = event.params.timestamp;
  const blockNumber = BigInt(event.block.number);
  const txHash = event.transaction.hash;
  const logIndex = event.logIndex;

  // Get vault share price
  let vaultEntity = await context.Vault.get(vault.toLowerCase());
  const vaultSharePrice = vaultEntity?.sharePrice ?? 0n;

  // Get adapter entity
  let adapter = await context.Adapter.get(adapterAddress.toLowerCase());
  
  if (adapter) {
    const newTotalInvested = adapter.totalInvested + usdcAmount;
    const newTotalRWABought = adapter.totalRWABought + rwaReceived;
    
    const updatedAdapter: Adapter = {
      ...adapter,
      totalInvested: newTotalInvested,
      totalRWABought: newTotalRWABought,
      currentIdleAssets: calculateIdleAssets({
        ...adapter,
        totalInvested: newTotalInvested,
      }),
      currentRWAHoldings: calculateRWAHoldings({
        ...adapter,
        totalRWABought: newTotalRWABought,
      }),
      investmentCount: adapter.investmentCount + 1,
      lastUpdatedAt: timestamp,
    };
    context.Adapter.set(updatedAdapter);
  }

  // Create investment record
  const investment = createAdapterInvestment(
    txHash,
    logIndex,
    adapterAddress,
    vault,
    usdcAmount,
    rwaReceived,
    executionPrice,
    oraclePrice,
    vaultSharePrice,
    timestamp,
    blockNumber
  );
  context.AdapterInvestment.set(investment);

  // Create unified transaction
  const vaultTx = createVaultTransaction(
    txHash,
    logIndex,
    adapterAddress,
    adapterAddress,
    ADAPTER_TX_TYPE.INVESTMENT_EXECUTED,
    timestamp,
    blockNumber,
    {
      assets: usdcAmount,
      rwaAmount: rwaReceived,
      executionPrice: executionPrice,
      oraclePrice: oraclePrice,
      sharePrice: vaultSharePrice,
      vault_id: vault,
      adapter_id: adapterAddress,
    }
  );
  context.VaultTransaction.set(vaultTx);

  // Store raw event
  const rawEvent = createRawInvestmentExecuted(
    txHash,
    logIndex,
    adapterAddress,
    vault,
    usdcAmount,
    rwaReceived,
    executionPrice,
    oraclePrice,
    timestamp,
    blockNumber
  );
  context.ZeroXMorphoAdapter_InvestmentExecuted.set(rawEvent);
});

/**
 * RedemptionExecuted - RWA tokens converted to USDC
 */
ZeroXMorphoAdapter.RedemptionExecuted.handler(async ({ event, context }) => {
  const adapterAddress = event.srcAddress;
  const vault = event.params.vault;
  const rwaAmount = event.params.rwaAmount;
  const usdcReceived = event.params.usdcReceived;
  const executionPrice = BigInt(event.params.executionPrice);
  const oraclePrice = BigInt(event.params.oraclePrice);
  const timestamp = event.params.timestamp;
  const blockNumber = BigInt(event.block.number);
  const txHash = event.transaction.hash;
  const logIndex = event.logIndex;

  // Get vault share price
  let vaultEntity = await context.Vault.get(vault.toLowerCase());
  const vaultSharePrice = vaultEntity?.sharePrice ?? 0n;

  // Get adapter entity
  let adapter = await context.Adapter.get(adapterAddress.toLowerCase());
  
  if (adapter) {
    const newTotalRedeemed = adapter.totalRedeemed + usdcReceived;
    const newTotalRWASold = adapter.totalRWASold + rwaAmount;
    
    const updatedAdapter: Adapter = {
      ...adapter,
      totalRedeemed: newTotalRedeemed,
      totalRWASold: newTotalRWASold,
      currentIdleAssets: calculateIdleAssets({
        ...adapter,
        totalRedeemed: newTotalRedeemed,
      }),
      currentRWAHoldings: calculateRWAHoldings({
        ...adapter,
        totalRWASold: newTotalRWASold,
      }),
      redemptionCount: adapter.redemptionCount + 1,
      lastUpdatedAt: timestamp,
    };
    context.Adapter.set(updatedAdapter);
  }

  // Create redemption record
  const redemption = createAdapterRedemption(
    txHash,
    logIndex,
    adapterAddress,
    vault,
    rwaAmount,
    usdcReceived,
    executionPrice,
    oraclePrice,
    vaultSharePrice,
    timestamp,
    blockNumber
  );
  context.AdapterRedemption.set(redemption);

  // Create unified transaction
  const vaultTx = createVaultTransaction(
    txHash,
    logIndex,
    adapterAddress,
    adapterAddress,
    ADAPTER_TX_TYPE.REDEMPTION_EXECUTED,
    timestamp,
    blockNumber,
    {
      assets: usdcReceived,
      rwaAmount: rwaAmount,
      executionPrice: executionPrice,
      oraclePrice: oraclePrice,
      sharePrice: vaultSharePrice,
      vault_id: vault,
      adapter_id: adapterAddress,
    }
  );
  context.VaultTransaction.set(vaultTx);

  // Store raw event
  const rawEvent = createRawRedemptionExecuted(
    txHash,
    logIndex,
    adapterAddress,
    vault,
    rwaAmount,
    usdcReceived,
    executionPrice,
    oraclePrice,
    timestamp,
    blockNumber
  );
  context.ZeroXMorphoAdapter_RedemptionExecuted.set(rawEvent);
});

/**
 * RWAPurchasedFromIdle - Keeper purchased RWA from idle assets
 */
ZeroXMorphoAdapter.RWAPurchasedFromIdle.handler(async ({ event, context }) => {
  const adapterAddress = event.srcAddress;
  const usdcSpent = event.params.usdcSpent;
  const rwaReceived = event.params.rwaReceived;
  const maxPrice = event.params.maxPrice;
  const blockNumber = BigInt(event.block.number);
  const blockTimestamp = BigInt(event.block.timestamp);
  const txHash = event.transaction.hash;
  const logIndex = event.logIndex;

  // Get adapter for vault_id
  let adapter = await context.Adapter.get(adapterAddress.toLowerCase());

  // Create unified transaction
  const vaultTx = createVaultTransaction(
    txHash,
    logIndex,
    adapterAddress,
    adapterAddress,
    ADAPTER_TX_TYPE.RWA_PURCHASED,
    blockTimestamp,
    blockNumber,
    {
      assets: usdcSpent,
      rwaAmount: rwaReceived,
      vault_id: adapter?.vault_id,
      adapter_id: adapterAddress,
    }
  );
  context.VaultTransaction.set(vaultTx);

  // Store raw event
  const rawEvent = createRawRWAPurchasedFromIdle(
    txHash,
    logIndex,
    adapterAddress,
    usdcSpent,
    rwaReceived,
    maxPrice,
    blockNumber,
    blockTimestamp
  );
  context.ZeroXMorphoAdapter_RWAPurchasedFromIdle.set(rawEvent);
});

/**
 * RWASoldToRealized - Keeper sold RWA to realized proceeds
 */
ZeroXMorphoAdapter.RWASoldToRealized.handler(async ({ event, context }) => {
  const adapterAddress = event.srcAddress;
  const rwaSold = event.params.rwaSold;
  const usdcReceived = event.params.usdcReceived;
  const minPrice = event.params.minPrice;
  const blockNumber = BigInt(event.block.number);
  const blockTimestamp = BigInt(event.block.timestamp);
  const txHash = event.transaction.hash;
  const logIndex = event.logIndex;

  // Get adapter for vault_id
  let adapter = await context.Adapter.get(adapterAddress.toLowerCase());

  // Create unified transaction
  const vaultTx = createVaultTransaction(
    txHash,
    logIndex,
    adapterAddress,
    adapterAddress,
    ADAPTER_TX_TYPE.RWA_SOLD,
    blockTimestamp,
    blockNumber,
    {
      assets: usdcReceived,
      rwaAmount: rwaSold,
      vault_id: adapter?.vault_id,
      adapter_id: adapterAddress,
    }
  );
  context.VaultTransaction.set(vaultTx);

  // Store raw event
  const rawEvent = createRawRWASoldToRealized(
    txHash,
    logIndex,
    adapterAddress,
    rwaSold,
    usdcReceived,
    minPrice,
    blockNumber,
    blockTimestamp
  );
  context.ZeroXMorphoAdapter_RWASoldToRealized.set(rawEvent);
});

/**
 * LiquidityShortfall - Deallocation failed due to insufficient liquidity
 */
ZeroXMorphoAdapter.LiquidityShortfall.handler(async ({ event, context }) => {
  const adapterAddress = event.srcAddress;
  const requested = event.params.requested;
  const available = event.params.available;
  const shortfall = event.params.shortfall;
  const blockNumber = BigInt(event.block.number);
  const blockTimestamp = BigInt(event.block.timestamp);
  const txHash = event.transaction.hash;
  const logIndex = event.logIndex;

  // Get adapter for vault_id
  let adapter = await context.Adapter.get(adapterAddress.toLowerCase());

  // Create unified transaction
  const vaultTx = createVaultTransaction(
    txHash,
    logIndex,
    adapterAddress,
    adapterAddress,
    ADAPTER_TX_TYPE.LIQUIDITY_SHORTFALL,
    blockTimestamp,
    blockNumber,
    {
      assets: requested,
      vault_id: adapter?.vault_id,
      adapter_id: adapterAddress,
    }
  );
  context.VaultTransaction.set(vaultTx);

  // Store raw event
  const rawEvent = createRawLiquidityShortfall(
    txHash,
    logIndex,
    adapterAddress,
    requested,
    available,
    shortfall,
    blockNumber,
    blockTimestamp
  );
  context.ZeroXMorphoAdapter_LiquidityShortfall.set(rawEvent);
});
