import { describe, expect, it } from 'vitest'
import { calculateBridgeCost } from './bridgeEngine'
import { calculateProfit } from './profitCalculator'
import { calculateRiskScore } from './riskModel'

describe('riskModel', () => {
  it('scores a high-margin no-bridge trade as strong', () => {
    const profit = calculateProfit({
      assetAmount: 1,
      buyPriceUsd: 10_000,
      sellPriceUsd: 10_350,
      withBridging: false,
      fees: {
        buyExchangeFeeRate: 0.0005,
        sellExchangeFeeRate: 0.0005,
        withdrawalFeeUsd: 1,
        depositFeeUsd: 0,
        networkGasFeeUsd: 1,
        tradeSlippageRate: 0.0001,
        executionRiskRate: 0.0001,
      },
    })
    const score = calculateRiskScore({
      profit,
      withBridging: false,
      transferAmountUsd: 10_000,
    })

    expect(score.band).toBe('strong')
    expect(score.score).toBeGreaterThanOrEqual(80)
  })

  it('scores a thin but positive bridged trade as moderate', () => {
    const bridgeCost = calculateBridgeCost({
      sourceChain: 'Polygon',
      destinationChain: 'BNB Chain',
      bridgeType: 'wormhole',
      transferAmountUsd: 50_000,
    })
    const profit = calculateProfit({
      assetAmount: 5,
      buyPriceUsd: 10_000,
      sellPriceUsd: 10_180,
      withBridging: true,
      bridgeCost,
      fees: {
        buyExchangeFeeRate: 0.0006,
        sellExchangeFeeRate: 0.0006,
        withdrawalFeeUsd: 5,
        depositFeeUsd: 1,
        networkGasFeeUsd: 3,
        tradeSlippageRate: 0.0002,
        executionRiskRate: 0.0002,
      },
    })
    const score = calculateRiskScore({
      profit,
      bridgeCost,
      withBridging: true,
      transferAmountUsd: 50_000,
    })

    expect(score.band).toBe('moderate')
  })

  it('scores a trade erased by bridge friction as avoid', () => {
    const bridgeCost = calculateBridgeCost({
      sourceChain: 'Ethereum',
      destinationChain: 'Solana',
      bridgeType: 'multichain',
      transferAmountUsd: 250_000,
    })
    const profit = calculateProfit({
      assetAmount: 25,
      buyPriceUsd: 10_000,
      sellPriceUsd: 10_030,
      withBridging: true,
      bridgeCost,
      fees: {
        buyExchangeFeeRate: 0.001,
        sellExchangeFeeRate: 0.001,
        withdrawalFeeUsd: 8,
        depositFeeUsd: 2,
        networkGasFeeUsd: 15,
        tradeSlippageRate: 0.0005,
        executionRiskRate: 0.0005,
      },
    })
    const score = calculateRiskScore({
      profit,
      bridgeCost,
      withBridging: true,
      transferAmountUsd: 250_000,
    })

    expect(score.band).toBe('avoid')
    expect(score.warnings.length).toBeGreaterThan(0)
  })
})
