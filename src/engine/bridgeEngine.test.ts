import { describe, expect, it } from 'vitest'
import { calculateBridgeCost } from './bridgeEngine'

describe('bridgeEngine', () => {
  it('includes every major cost component for a cross-chain DeFi bridge', () => {
    const bridgeCost = calculateBridgeCost({
      sourceChain: 'Ethereum',
      destinationChain: 'Arbitrum',
      bridgeType: 'layerzero',
      transferAmountUsd: 10_000,
    })

    expect(bridgeCost.fixedFeeUsd).toBeGreaterThan(0)
    expect(bridgeCost.variableFeeUsd).toBeGreaterThan(0)
    expect(bridgeCost.sourceGasUsd).toBeGreaterThan(0)
    expect(bridgeCost.destinationGasUsd).toBeGreaterThan(0)
    expect(bridgeCost.relayerFeeUsd).toBeGreaterThan(0)
    expect(bridgeCost.liquidityPoolSlippageUsd).toBeGreaterThan(0)
    expect(bridgeCost.totalBridgeCostUsd).toBeGreaterThan(0)
    expect(bridgeCost.priceMovementRiskUsd).toBeGreaterThan(0)
    expect(bridgeCost.latencySeconds).toBeGreaterThan(0)
  })

  it('never treats a positive cross-chain bridge as zero-cost', () => {
    const bridgeCost = calculateBridgeCost({
      sourceChain: 'Polygon',
      destinationChain: 'Solana',
      bridgeType: 'centralized',
      transferAmountUsd: 500,
    })

    expect(bridgeCost.isCrossChain).toBe(true)
    expect(bridgeCost.totalBridgeCostUsd).toBeGreaterThan(0)
  })

  it('adds a shortage penalty above 20 percent of mocked pool depth', () => {
    const baseline = calculateBridgeCost({
      sourceChain: 'Ethereum',
      destinationChain: 'Solana',
      bridgeType: 'stargate',
      transferAmountUsd: 1_000,
    })
    const oversized = calculateBridgeCost({
      sourceChain: 'Ethereum',
      destinationChain: 'Solana',
      bridgeType: 'stargate',
      transferAmountUsd: baseline.poolDepthUsd * 0.3,
    })

    expect(oversized.liquidityShortagePenaltyUsd).toBeGreaterThan(0)
    expect(oversized.utilizationRatio).toBeGreaterThan(0.2)
  })

  it('is deterministic for identical inputs', () => {
    const input = {
      sourceChain: 'BNB Chain' as const,
      destinationChain: 'Optimism' as const,
      bridgeType: 'wormhole' as const,
      transferAmountUsd: 12_500,
    }

    expect(calculateBridgeCost(input)).toEqual(calculateBridgeCost(input))
  })
})
