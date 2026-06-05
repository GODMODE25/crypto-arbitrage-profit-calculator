export interface FeeSettings {
  buyExchangeFeeRate: number
  sellExchangeFeeRate: number
  withdrawalFeeUsd: number
  depositFeeUsd: number
  networkGasFeeUsd: number
  tradeSlippageRate: number
  executionRiskRate: number
}

export interface ExchangeFeeInput extends FeeSettings {
  buyNotionalUsd: number
  sellNotionalUsd: number
}

export interface FeeBreakdown {
  buyExchangeFeeUsd: number
  sellExchangeFeeUsd: number
  withdrawalFeeUsd: number
  depositFeeUsd: number
  networkGasFeeUsd: number
  tradeSlippageUsd: number
  executionRiskAdjustmentUsd: number
  totalFeesUsd: number
}

function sanitize(value: number) {
  return Number.isFinite(value) ? Math.max(0, value) : 0
}

function roundUsd(value: number) {
  return Math.round(value * 100) / 100
}

export function calculateFeeBreakdown(input: ExchangeFeeInput): FeeBreakdown {
  const buyNotionalUsd = sanitize(input.buyNotionalUsd)
  const sellNotionalUsd = sanitize(input.sellNotionalUsd)
  const transferNotionalUsd = Math.max(buyNotionalUsd, sellNotionalUsd)

  const buyExchangeFeeUsd = roundUsd(buyNotionalUsd * sanitize(input.buyExchangeFeeRate))
  const sellExchangeFeeUsd = roundUsd(sellNotionalUsd * sanitize(input.sellExchangeFeeRate))
  const withdrawalFeeUsd = roundUsd(sanitize(input.withdrawalFeeUsd))
  const depositFeeUsd = roundUsd(sanitize(input.depositFeeUsd))
  const networkGasFeeUsd = roundUsd(sanitize(input.networkGasFeeUsd))
  const tradeSlippageUsd = roundUsd(transferNotionalUsd * sanitize(input.tradeSlippageRate))
  const executionRiskAdjustmentUsd = roundUsd(
    transferNotionalUsd * sanitize(input.executionRiskRate),
  )
  const totalFeesUsd = roundUsd(
    buyExchangeFeeUsd +
      sellExchangeFeeUsd +
      withdrawalFeeUsd +
      depositFeeUsd +
      networkGasFeeUsd +
      tradeSlippageUsd +
      executionRiskAdjustmentUsd,
  )

  return {
    buyExchangeFeeUsd,
    sellExchangeFeeUsd,
    withdrawalFeeUsd,
    depositFeeUsd,
    networkGasFeeUsd,
    tradeSlippageUsd,
    executionRiskAdjustmentUsd,
    totalFeesUsd,
  }
}
