/**
 * Pixel Ball Market Making Utility
 * 
 * Handles fee calculation, liquidity redistribution logic, and volatility-triggered burns.
 * This is the core engine that drives the snowball growth mechanic.
 */

import Decimal from 'decimal.js';

// ==================== TYPES ====================

export interface FeeConfig {
  /** Creator fee in basis points (e.g., 500 = 5%) */
  creatorFeeBps: number;
  /** Liquidity allocation percentage (e.g., 60 for 60%) */
  liquidityAllocationPercent: number;
  /** Stabilization reserve percentage (e.g., 30 for 30%) */
  stabilizationReservePercent: number;
  /** Operations fee percentage (e.g., 10 for 10%) */
  operationsFeePercent: number;
  /** Volatility threshold for burn trigger in basis points */
  burnTriggerBps: number;
  /** Minimum SOL required for liquidity operations */
  liquidityThreshold: number;
}

export interface TransactionMetrics {
  /** Original transaction amount */
  transactionAmount: Decimal;
  /** Creator fee collected */
  creatorFee: Decimal;
  /** Amount transferred to user */
  userAmount: Decimal;
  /** Timestamp of transaction */
  timestamp: number;
  /** Transaction signature (for tracking) */
  txSignature?: string;
}

export interface LiquidityRedistribution {
  /** Total fees available for redistribution */
  totalAvailableFees: Decimal;
  /** Amount allocated to liquidity pool */
  liquidityAllocation: Decimal;
  /** Amount allocated to stabilization reserve */
  stabilizationReserve: Decimal;
  /** Amount allocated to operations */
  operationsFee: Decimal;
  /** Epoch number */
  epoch: number;
  /** Timestamp of redistribution */
  timestamp: number;
}

export interface VolatilityAnalysis {
  /** Price change in basis points */
  volatilityBps: number;
  /** Current price */
  currentPrice: Decimal;
  /** Previous price */
  previousPrice: Decimal;
  /** Is volatility spike triggered? */
  isBurnTriggered: boolean;
  /** Suggested burn amount */
  suggestedBurnAmount: Decimal;
  /** Analysis timestamp */
  timestamp: number;
}

export interface GrowthProjection {
  /** Starting volume per day */
  startingDailyVolume: Decimal;
  /** Projected daily volume after hours */
  projectedDailyVolume: Decimal;
  /** Projected liquidity depth */
  projectedLiquidityDepth: Decimal;
  /** Number of days projected */
  daysProjected: number;
  /** Estimated multiplier */
  growthMultiplier: Decimal;
}

// ==================== CORE FEE CALCULATOR ====================

export class FeeCalculator {
  private config: FeeConfig;
  private precision: number = 18; // Use 18 decimals for precision

  constructor(config: Partial<FeeConfig> = {}) {
    this.config = {
      creatorFeeBps: config.creatorFeeBps ?? 500, // 5% default
      liquidityAllocationPercent: config.liquidityAllocationPercent ?? 60,
      stabilizationReservePercent: config.stabilizationReservePercent ?? 30,
      operationsFeePercent: config.operationsFeePercent ?? 10,
      burnTriggerBps: config.burnTriggerBps ?? 1500, // 15% volatility
      liquidityThreshold: config.liquidityThreshold ?? 10000000, // 10M satoshis
    };

    // Validate allocation percentages sum to 100%
    const total = 
      this.config.liquidityAllocationPercent +
      this.config.stabilizationReservePercent +
      this.config.operationsFeePercent;

    if (total !== 100) {
      throw new Error(`Fee allocation percentages must sum to 100%, got ${total}%`);
    }
  }

  /**
   * Calculate creator fee on a transaction amount
   */
  calculateCreatorFee(amount: Decimal | number): Decimal {
    const decimal = new Decimal(amount);
    return decimal.times(this.config.creatorFeeBps).dividedBy(10000);
  }

  /**
   * Calculate user-received amount (transaction amount minus fee)
   */
  calculateUserAmount(amount: Decimal | number): Decimal {
    const decimal = new Decimal(amount);
    const fee = this.calculateCreatorFee(decimal);
    return decimal.minus(fee);
  }

  /**
   * Process a complete transaction and return metrics
   */
  processTransaction(amount: Decimal | number, txSignature?: string): TransactionMetrics {
    const transactionAmount = new Decimal(amount);
    const creatorFee = this.calculateCreatorFee(transactionAmount);
    const userAmount = this.calculateUserAmount(transactionAmount);

    return {
      transactionAmount,
      creatorFee,
      userAmount,
      timestamp: Date.now(),
      txSignature,
    };
  }

  /**
   * Calculate minimum acceptable fee (for slippage protection)
   */
  calculateMinimumFeeProtection(amount: Decimal | number, slippageTolerance: Decimal | number): Decimal {
    const decimal = new Decimal(amount);
    const slippage = new Decimal(slippageTolerance);
    const baseFee = this.calculateCreatorFee(decimal);
    
    // Return maximum acceptable fee (fee + slippage tolerance)
    return baseFee.plus(decimal.times(slippage).dividedBy(10000));
  }

  /**
   * Get current fee configuration
   */
  getConfig(): FeeConfig {
    return { ...this.config };
  }

  /**
   * Update fee configuration (for protocol governance)
   */
  updateConfig(newConfig: Partial<FeeConfig>): void {
    if (newConfig.creatorFeeBps !== undefined) {
      if (newConfig.creatorFeeBps > 1000) {
        throw new Error("Creator fee cannot exceed 10% (1000 basis points)");
      }
      this.config.creatorFeeBps = newConfig.creatorFeeBps;
    }

    if (newConfig.burnTriggerBps !== undefined) {
      this.config.burnTriggerBps = newConfig.burnTriggerBps;
    }

    // Validate allocation percentages if any changed
    const allocationConfig = {
      liquidityAllocationPercent: newConfig.liquidityAllocationPercent ?? this.config.liquidityAllocationPercent,
      stabilizationReservePercent: newConfig.stabilizationReservePercent ?? this.config.stabilizationReservePercent,
      operationsFeePercent: newConfig.operationsFeePercent ?? this.config.operationsFeePercent,
    };

    const total = 
      allocationConfig.liquidityAllocationPercent +
      allocationConfig.stabilizationReservePercent +
      allocationConfig.operationsFeePercent;

    if (total !== 100) {
      throw new Error(`Fee allocation percentages must sum to 100%, got ${total}%`);
    }

    Object.assign(this.config, newConfig);
  }
}

// ==================== LIQUIDITY REDISTRIBUTION ====================

export class LiquidityRedistributor {
  private feeCalculator: FeeCalculator;
  private accumulatedFees: Decimal = new Decimal(0);
  private epoch: number = 0;

  constructor(config?: Partial<FeeConfig>) {
    this.feeCalculator = new FeeCalculator(config);
  }

  /**
   * Add fees to the accumulated pool
   */
  accumulateFee(amount: Decimal | number): void {
    this.accumulatedFees = this.accumulatedFees.plus(new Decimal(amount));
  }

  /**
   * Calculate liquidity redistribution from accumulated fees
   */
  calculateRedistribution(): LiquidityRedistribution {
    const totalFees = this.accumulatedFees;
    const config = this.feeCalculator.getConfig();

    const liquidityAllocation = totalFees
      .times(config.liquidityAllocationPercent)
      .dividedBy(100);

    const stabilizationReserve = totalFees
      .times(config.stabilizationReservePercent)
      .dividedBy(100);

    const operationsFee = totalFees
      .times(config.operationsFeePercent)
      .dividedBy(100);

    return {
      totalAvailableFees: totalFees,
      liquidityAllocation,
      stabilizationReserve,
      operationsFee,
      epoch: this.epoch,
      timestamp: Date.now(),
    };
  }

  /**
   * Execute redistribution and reset accumulated fees
   */
  executeRedistribution(): LiquidityRedistribution {
    const redistribution = this.calculateRedistribution();
    this.accumulatedFees = new Decimal(0);
    this.epoch += 1;
    return redistribution;
  }

  /**
   * Get current accumulated fees without executing redistribution
   */
  getAccumulatedFees(): Decimal {
    return this.accumulatedFees;
  }

  /**
   * Get current epoch
   */
  getEpoch(): number {
    return this.epoch;
  }

  /**
   * Reset fee accumulator (emergency function)
   */
  resetAccumulator(): void {
    this.accumulatedFees = new Decimal(0);
  }
}

// ==================== VOLATILITY & BURN LOGIC ====================

export class VolatilityManager {
  private config: FeeConfig;
  private priceHistory: Array<{ price: Decimal; timestamp: number }> = [];
  private maxHistorySize: number = 100;

  constructor(config?: Partial<FeeConfig>) {
    this.config = {
      creatorFeeBps: config?.creatorFeeBps ?? 500,
      liquidityAllocationPercent: config?.liquidityAllocationPercent ?? 60,
      stabilizationReservePercent: config?.stabilizationReservePercent ?? 30,
      operationsFeePercent: config?.operationsFeePercent ?? 10,
      burnTriggerBps: config?.burnTriggerBps ?? 1500,
      liquidityThreshold: config?.liquidityThreshold ?? 10000000,
    };
  }

  /**
   * Record a price point
   */
  recordPrice(price: Decimal | number): void {
    this.priceHistory.push({
      price: new Decimal(price),
      timestamp: Date.now(),
    });

    // Keep only recent history
    if (this.priceHistory.length > this.maxHistorySize) {
      this.priceHistory = this.priceHistory.slice(-this.maxHistorySize);
    }
  }

  /**
   * Analyze volatility between two price points
   */
  analyzeVolatility(currentPrice: Decimal | number, previousPrice: Decimal | number): VolatilityAnalysis {
    const current = new Decimal(currentPrice);
    const previous = new Decimal(previousPrice);

    if (previous.isZero()) {
      throw new Error("Previous price cannot be zero");
    }

    // Calculate percentage change
    const change = current.minus(previous).abs();
    const volatilityDecimal = change.dividedBy(previous).times(10000);
    const volatilityBps = volatilityDecimal.toNumber();

    // Check if burn is triggered
    const isBurnTriggered = volatilityBps > this.config.burnTriggerBps;

    // Calculate suggested burn amount (proportional to volatility)
    // Higher volatility = more aggressive burn
    const suggestedBurnAmount = volatilityBps > this.config.burnTriggerBps
      ? new Decimal(volatilityBps - this.config.burnTriggerBps)
          .dividedBy(10000)
      : new Decimal(0);

    return {
      volatilityBps,
      currentPrice: current,
      previousPrice: previous,
      isBurnTriggered,
      suggestedBurnAmount,
      timestamp: Date.now(),
    };
  }

  /**
   * Get average volatility over time window
   */
  getAverageVolatility(windowMinutes: number = 60): Decimal {
    const now = Date.now();
    const windowMs = windowMinutes * 60 * 1000;
    const recentPrices = this.priceHistory.filter(p => now - p.timestamp <= windowMs);

    if (recentPrices.length < 2) {
      return new Decimal(0);
    }

    let totalVolatility = new Decimal(0);
    for (let i = 1; i < recentPrices.length; i++) {
      const change = recentPrices[i].price
        .minus(recentPrices[i - 1].price)
        .abs();
      const volInBps = change
        .dividedBy(recentPrices[i - 1].price)
        .times(10000);
      totalVolatility = totalVolatility.plus(volInBps);
    }

    return totalVolatility.dividedBy(recentPrices.length - 1);
  }

  /**
   * Get price history
   */
  getPriceHistory(): Array<{ price: Decimal; timestamp: number }> {
    return [...this.priceHistory];
  }

  /**
   * Clear price history
   */
  clearHistory(): void {
    this.priceHistory = [];
  }
}

// ==================== GROWTH PROJECTIONS ====================

export class GrowthProjector {
  private feeCalculator: FeeCalculator;

  constructor(config?: Partial<FeeConfig>) {
    this.feeCalculator = new FeeCalculator(config);
  }

  /**
   * Project token growth based on initial volume and fee redistribution
   * This demonstrates the snowball effect
   */
  projectGrowth(
    initialDailyVolume: Decimal | number,
    initialLiquidityDepth: Decimal | number,
    daysToProject: number = 7,
    growthFactor: number = 1.5 // Volume grows 50% per day (adjustable)
  ): GrowthProjection[] {
    const projections: GrowthProjection[] = [];
    let currentVolume = new Decimal(initialDailyVolume);
    let currentLiquidity = new Decimal(initialLiquidityDepth);
    const config = this.feeCalculator.getConfig();

    for (let day = 0; day < daysToProject; day++) {
      // Calculate fees from current volume
      const dailyFees = this.feeCalculator.calculateCreatorFee(currentVolume);

      // Calculate liquidity injection
      const liquidityInjection = dailyFees
        .times(config.liquidityAllocationPercent)
        .dividedBy(100);

      // Update liquidity depth
      currentLiquidity = currentLiquidity.plus(liquidityInjection);

      // Project volume growth (better liquidity attracts more traders)
      const growthMultiplier = new Decimal(growthFactor);
      currentVolume = currentVolume.times(growthMultiplier);

      projections.push({
        startingDailyVolume: projections[day - 1]?.projectedDailyVolume ?? new Decimal(initialDailyVolume),
        projectedDailyVolume: currentVolume,
        projectedLiquidityDepth: currentLiquidity,
        daysProjected: day + 1,
        growthMultiplier: growthMultiplier,
      });
    }

    return projections;
  }

  /**
   * Calculate breakeven point for self-sustaining growth
   */
  calculateBreakevenVolume(liquidityDepthTarget: Decimal | number): Decimal {
    const target = new Decimal(liquidityDepthTarget);
    const config = this.feeCalculator.getConfig();

    // Required daily fees = target liquidity / (liquidity allocation %)
    const requiredDailyFees = target
      .dividedBy(config.liquidityAllocationPercent)
      .times(100);

    // Required volume = required fees / creator fee %
    const requiredVolume = requiredDailyFees
      .times(10000)
      .dividedBy(config.creatorFeeBps);

    return requiredVolume;
  }
}

// ==================== BATCH OPERATION PROCESSOR ====================

export class BatchProcessor {
  private feeCalculator: FeeCalculator;
  private redistributor: LiquidityRedistributor;
  private volatilityManager: VolatilityManager;

  constructor(config?: Partial<FeeConfig>) {
    this.feeCalculator = new FeeCalculator(config);
    this.redistributor = new LiquidityRedistributor(config);
    this.volatilityManager = new VolatilityManager(config);
  }

  /**
   * Process multiple transactions in a batch
   */
  processBatch(transactions: Array<Decimal | number>): {
    totalTransactions: number;
    totalVolume: Decimal;
    totalFees: Decimal;
    transactions: TransactionMetrics[];
  } {
    const processedTransactions: TransactionMetrics[] = [];
    let totalVolume = new Decimal(0);
    let totalFees = new Decimal(0);

    for (const tx of transactions) {
      const metrics = this.feeCalculator.processTransaction(tx);
      processedTransactions.push(metrics);
      totalVolume = totalVolume.plus(metrics.transactionAmount);
      totalFees = totalFees.plus(metrics.creatorFee);
      this.redistributor.accumulateFee(metrics.creatorFee);
    }

    return {
      totalTransactions: transactions.length,
      totalVolume,
      totalFees,
      transactions: processedTransactions,
    };
  }

  /**
   * Get complete batch state including redistribution analysis
   */
  getBatchState(): {
    accumulatedFees: Decimal;
    projectedRedistribution: LiquidityRedistribution;
    epoch: number;
  } {
    return {
      accumulatedFees: this.redistributor.getAccumulatedFees(),
      projectedRedistribution: this.redistributor.calculateRedistribution(),
      epoch: this.redistributor.getEpoch(),
    };
  }
}

// ==================== EXPORTS ====================

export default {
  FeeCalculator,
  LiquidityRedistributor,
  VolatilityManager,
  GrowthProjector,
  BatchProcessor,
};
