import { describe, expect, it } from 'vitest'
import { BRIDGE_TYPES, calculateBridgeCost } from './bridgeEngine'
import { calculateProfit, suggestRoutes } from './profitCalculator'

const fees = {
  buyExchangeFeeRate: 0.001,
  sellExchangeFeeRate: 0.001,
  withdrawalFeeUsd: 4,
  depositFeeUsd: 1,
  networkGasFeeUsd: 6,
  tradeSlippageRate: 0.0005,
  executionRiskRate: 0.0002,
}

describe('profitCalculator', () => {
  it('subtracts bridge costs only when bridging is enabled', () => {
    const bridgeCost = calculateBridgeCost({
      sourceChain: 'Ethereum',
      destinationChain: 'Arbitrum',
      bridgeType: 'stargate',
      transferAmountUsd: 10_000,
    })
    const withoutBridge = calculateProfit({
      assetAmount: 1,
      buyPriceUsd: 10_000,
      sellPriceUsd: 10_250,
      fees,
      withBridging: false,
      bridgeCost,
    })
    const withBridge = calculateProfit({
      assetAmount: 1,
      buyPriceUsd: 10_000,
      sellPriceUsd: 10_250,
      fees,
      withBridging: true,
      bridgeCost,
    })

    expect(withBridge.netProfitUsd).toBeCloseTo(
      withoutBridge.netProfitUsd - bridgeCost.totalBridgeCostUsd,
    )
  })

  it('subtracts bridge price movement risk from effective profit', () => {
    const bridgeCost = calculateBridgeCost({
      sourceChain: 'Ethereum',
      destinationChain: 'Optimism',
      bridgeType: 'layerzero',
      transferAmountUsd: 10_000,
    })
    const profit = calculateProfit({
      assetAmount: 1,
      buyPriceUsd: 10_000,
      sellPriceUsd: 10_300,
      fees,
      withBridging: true,
      bridgeCost,
    })

    expect(profit.effectiveProfitUsd).toBeCloseTo(
      profit.netProfitUsd - bridgeCost.priceMovementRiskUsd,
    )
  })

  it('suggests the cheapest bridge and highest effective-profit route', () => {
    const suggestion = suggestRoutes({
      sourceChain: 'Ethereum',
      destinationChain: 'Polygon',
      transferAmountUsd: 12_000,
      assetAmount: 1,
      buyPriceUsd: 10_000,
      sellPriceUsd: 10_350,
      fees,
    })
    const cheapestCost = Math.min(
      ...suggestion.candidates.map((candidate) => candidate.bridgeCost.totalBridgeCostUsd),
    )
    const bestEffectiveProfit = Math.max(
      ...suggestion.candidates.map((candidate) => candidate.profit.effectiveProfitUsd),
    )

    expect(suggestion.candidates).toHaveLength(BRIDGE_TYPES.length)
    expect(suggestion.cheapestBridge.bridgeCost.totalBridgeCostUsd).toBe(cheapestCost)
    expect(suggestion.highestEffectiveProfit.profit.effectiveProfitUsd).toBe(bestEffectiveProfit)
  })
})
