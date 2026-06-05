import { describe, expect, it } from 'vitest'
import { calculateFeeBreakdown } from './feeEngine'

describe('feeEngine', () => {
  it('calculates exchange, transfer, slippage, and execution fees', () => {
    const fees = calculateFeeBreakdown({
      buyNotionalUsd: 10_000,
      sellNotionalUsd: 10_500,
      buyExchangeFeeRate: 0.001,
      sellExchangeFeeRate: 0.0012,
      withdrawalFeeUsd: 5,
      depositFeeUsd: 1,
      networkGasFeeUsd: 8,
      tradeSlippageRate: 0.0005,
      executionRiskRate: 0.0003,
    })

    expect(fees.buyExchangeFeeUsd).toBe(10)
    expect(fees.sellExchangeFeeUsd).toBe(12.6)
    expect(fees.withdrawalFeeUsd).toBe(5)
    expect(fees.depositFeeUsd).toBe(1)
    expect(fees.networkGasFeeUsd).toBe(8)
    expect(fees.tradeSlippageUsd).toBe(5.25)
    expect(fees.executionRiskAdjustmentUsd).toBe(3.15)
    expect(fees.totalFeesUsd).toBe(45)
  })
})
