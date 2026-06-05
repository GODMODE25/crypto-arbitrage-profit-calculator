import type { BridgeCostBreakdown } from './bridgeEngine'
import type { ProfitResult } from './profitCalculator'

export type ViabilityBand = 'strong' | 'moderate' | 'avoid'

export interface RiskScore {
  score: number
  band: ViabilityBand
  label: string
  factorScores: {
    profitMargin: number
    liquidityDepth: number
    bridgeDelay: number
    feeToProfit: number
  }
  warnings: string[]
  explanation: string
}

export interface RiskScoreInput {
  profit: ProfitResult
  bridgeCost?: BridgeCostBreakdown
  withBridging: boolean
  transferAmountUsd: number
}

function clamp(value: number, min: number, max: number) {
  return Math.min(Math.max(value, min), max)
}

function scoreLiquidity(utilizationRatio: number) {
  if (utilizationRatio <= 0.08) {
    return 100
  }

  if (utilizationRatio <= 0.2) {
    return 75
  }

  if (utilizationRatio <= 0.35) {
    return 45
  }

  return 15
}

function scoreBridgeDelay(latencySeconds: number) {
  if (latencySeconds <= 120) {
    return 100
  }

  if (latencySeconds <= 300) {
    return 75
  }

  if (latencySeconds <= 600) {
    return 45
  }

  return 15
}

function scoreFeeRatio(feeToProfitRatio: number) {
  if (!Number.isFinite(feeToProfitRatio) || feeToProfitRatio >= 1) {
    return 5
  }

  if (feeToProfitRatio <= 0.25) {
    return 100
  }

  if (feeToProfitRatio <= 0.5) {
    return 70 + ((0.5 - feeToProfitRatio) / 0.25) * 30
  }

  return 30 + ((1 - feeToProfitRatio) / 0.5) * 40
}

function getBand(score: number): ViabilityBand {
  if (score >= 80) {
    return 'strong'
  }

  if (score >= 50) {
    return 'moderate'
  }

  return 'avoid'
}

function getLabel(band: ViabilityBand) {
  if (band === 'strong') {
    return 'Strong opportunity'
  }

  if (band === 'moderate') {
    return 'Moderate opportunity'
  }

  return 'Avoid'
}

export function calculateRiskScore(input: RiskScoreInput): RiskScore {
  const bridgeCost = input.withBridging ? input.bridgeCost : undefined
  const profitMarginScore = clamp((input.profit.profitMarginPct / 1.5) * 100, 0, 100)
  const liquidityDepthScore = bridgeCost
    ? scoreLiquidity(bridgeCost.utilizationRatio)
    : 100
  const bridgeDelayScore = bridgeCost ? scoreBridgeDelay(bridgeCost.latencySeconds) : 100
  const feeToProfitScore = scoreFeeRatio(input.profit.feeToProfitRatio)
  const score = Math.round(
    profitMarginScore * 0.35 +
      liquidityDepthScore * 0.25 +
      bridgeDelayScore * 0.2 +
      feeToProfitScore * 0.2,
  )
  const band = getBand(score)
  const warnings: string[] = []

  if (input.profit.effectiveProfitUsd <= 0) {
    warnings.push('Effective profit is zero or negative after modeled friction.')
  }

  if (input.profit.feeToProfitRatio >= 1) {
    warnings.push('Fees and risk consume at least the full gross spread.')
  }

  if (bridgeCost && bridgeCost.utilizationRatio > 0.2) {
    warnings.push('Transfer size exceeds the 20% pool-depth no-go threshold.')
  }

  if (bridgeCost && bridgeCost.latencySeconds > 600) {
    warnings.push('Bridge latency is high enough to amplify drift risk.')
  }

  if (input.transferAmountUsd <= 0) {
    warnings.push('Transfer amount must be positive for a tradable route.')
  }

  return {
    score,
    band,
    label: getLabel(band),
    factorScores: {
      profitMargin: Math.round(profitMarginScore),
      liquidityDepth: liquidityDepthScore,
      bridgeDelay: bridgeDelayScore,
      feeToProfit: Math.round(feeToProfitScore),
    },
    warnings,
    explanation:
      band === 'strong'
        ? 'The modeled spread survives fees, liquidity pressure, and bridge-delay risk.'
        : band === 'moderate'
          ? 'The trade can work, but costs or timing leave limited cushion.'
          : 'The modeled friction erases too much of the paper spread.',
  }
}
