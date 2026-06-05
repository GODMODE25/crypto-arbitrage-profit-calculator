import {
  BRIDGE_TYPES,
  BRIDGE_TYPE_LABELS,
  calculateBridgeCost,
  type BridgeCostBreakdown,
  type BridgeType,
  type Chain,
} from './bridgeEngine'
import { calculateFeeBreakdown, type FeeBreakdown, type FeeSettings } from './feeEngine'
import { calculateRiskScore } from './riskModel'
import type { RiskScore } from './riskModel'

export interface ProfitInput {
  assetAmount: number
  buyPriceUsd: number
  sellPriceUsd: number
  fees: FeeSettings
  withBridging: boolean
  bridgeCost?: BridgeCostBreakdown
}

export interface ProfitResult {
  buyNotionalUsd: number
  sellNotionalUsd: number
  grossProfitUsd: number
  feeBreakdown: FeeBreakdown
  bridgeCostUsd: number
  priceMovementRiskDuringBridgeUsd: number
  netProfitUsd: number
  effectiveProfitUsd: number
  profitMarginPct: number
  feeToProfitRatio: number
  totalCostUsd: number
  totalCostIncludingRiskUsd: number
}

export interface RouteSuggestionInput {
  sourceChain: Chain
  destinationChain: Chain
  transferAmountUsd: number
  assetAmount: number
  buyPriceUsd: number
  sellPriceUsd: number
  fees: FeeSettings
  volatilityBpsPerMinute?: number
}

export interface RouteCandidate {
  bridgeType: BridgeType
  bridgeLabel: string
  bridgeCost: BridgeCostBreakdown
  profit: ProfitResult
  risk: RiskScore
}

export interface RouteSuggestion {
  cheapestBridge: RouteCandidate
  highestEffectiveProfit: RouteCandidate
  candidates: RouteCandidate[]
}

function sanitize(value: number) {
  return Number.isFinite(value) ? Math.max(0, value) : 0
}

function roundUsd(value: number) {
  return Math.round(value * 100) / 100
}

function calculateFeeToProfitRatio(totalCostIncludingRiskUsd: number, grossProfitUsd: number) {
  if (grossProfitUsd <= 0) {
    return Number.POSITIVE_INFINITY
  }

  return totalCostIncludingRiskUsd / grossProfitUsd
}

export function calculateProfit(input: ProfitInput): ProfitResult {
  const assetAmount = sanitize(input.assetAmount)
  const buyPriceUsd = sanitize(input.buyPriceUsd)
  const sellPriceUsd = sanitize(input.sellPriceUsd)
  const buyNotionalUsd = roundUsd(assetAmount * buyPriceUsd)
  const sellNotionalUsd = roundUsd(assetAmount * sellPriceUsd)
  const grossProfitUsd = roundUsd((sellPriceUsd - buyPriceUsd) * assetAmount)
  const feeBreakdown = calculateFeeBreakdown({
    ...input.fees,
    buyNotionalUsd,
    sellNotionalUsd,
  })
  const bridgeCostUsd =
    input.withBridging && input.bridgeCost ? input.bridgeCost.totalBridgeCostUsd : 0
  const priceMovementRiskDuringBridgeUsd =
    input.withBridging && input.bridgeCost ? input.bridgeCost.priceMovementRiskUsd : 0
  const totalCostUsd = roundUsd(feeBreakdown.totalFeesUsd + bridgeCostUsd)
  const totalCostIncludingRiskUsd = roundUsd(totalCostUsd + priceMovementRiskDuringBridgeUsd)
  const netProfitUsd = roundUsd(grossProfitUsd - totalCostUsd)
  const effectiveProfitUsd = roundUsd(netProfitUsd - priceMovementRiskDuringBridgeUsd)
  const profitMarginPct = buyNotionalUsd > 0 ? (effectiveProfitUsd / buyNotionalUsd) * 100 : 0
  const feeToProfitRatio = calculateFeeToProfitRatio(totalCostIncludingRiskUsd, grossProfitUsd)

  return {
    buyNotionalUsd,
    sellNotionalUsd,
    grossProfitUsd,
    feeBreakdown,
    bridgeCostUsd,
    priceMovementRiskDuringBridgeUsd,
    netProfitUsd,
    effectiveProfitUsd,
    profitMarginPct,
    feeToProfitRatio,
    totalCostUsd,
    totalCostIncludingRiskUsd,
  }
}

export function suggestRoutes(input: RouteSuggestionInput): RouteSuggestion {
  const candidates = BRIDGE_TYPES.map((bridgeType) => {
    const bridgeCost = calculateBridgeCost({
      sourceChain: input.sourceChain,
      destinationChain: input.destinationChain,
      bridgeType,
      transferAmountUsd: input.transferAmountUsd,
      volatilityBpsPerMinute: input.volatilityBpsPerMinute,
    })
    const profit = calculateProfit({
      assetAmount: input.assetAmount,
      buyPriceUsd: input.buyPriceUsd,
      sellPriceUsd: input.sellPriceUsd,
      fees: input.fees,
      withBridging: true,
      bridgeCost,
    })
    const risk = calculateRiskScore({
      profit,
      bridgeCost,
      withBridging: true,
      transferAmountUsd: input.transferAmountUsd,
    })

    return {
      bridgeType,
      bridgeLabel: BRIDGE_TYPE_LABELS[bridgeType],
      bridgeCost,
      profit,
      risk,
    }
  })

  const cheapestBridge = candidates.reduce((best, candidate) =>
    candidate.bridgeCost.totalBridgeCostUsd < best.bridgeCost.totalBridgeCostUsd
      ? candidate
      : best,
  )
  const highestEffectiveProfit = candidates.reduce((best, candidate) =>
    candidate.profit.effectiveProfitUsd > best.profit.effectiveProfitUsd ? candidate : best,
  )

  return {
    cheapestBridge,
    highestEffectiveProfit,
    candidates: [...candidates].sort(
      (a, b) => b.profit.effectiveProfitUsd - a.profit.effectiveProfitUsd,
    ),
  }
}
