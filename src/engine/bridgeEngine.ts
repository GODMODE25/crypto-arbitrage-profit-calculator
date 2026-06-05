export const CHAINS = [
  'Ethereum',
  'Arbitrum',
  'Optimism',
  'Polygon',
  'BNB Chain',
  'Solana',
] as const

export type Chain = (typeof CHAINS)[number]

export const BRIDGE_TYPES = [
  'centralized',
  'layerzero',
  'wormhole',
  'multichain',
  'stargate',
] as const

export type BridgeType = (typeof BRIDGE_TYPES)[number]
export type RiskLevel = 'low' | 'medium' | 'high'

export const BRIDGE_TYPE_LABELS: Record<BridgeType, string> = {
  centralized: 'Centralized internal transfer',
  layerzero: 'LayerZero-style bridge',
  wormhole: 'Wormhole-style bridge',
  multichain: 'Multichain mocked route',
  stargate: 'Stargate liquidity pool',
}

export interface BridgeCostInput {
  sourceChain: Chain
  destinationChain: Chain
  bridgeType: BridgeType
  transferAmountUsd: number
  volatilityBpsPerMinute?: number
}

export interface BridgeCostBreakdown {
  sourceChain: Chain
  destinationChain: Chain
  bridgeType: BridgeType
  bridgeLabel: string
  isCrossChain: boolean
  fixedFeeUsd: number
  variableFeeUsd: number
  sourceGasUsd: number
  destinationGasUsd: number
  relayerFeeUsd: number
  liquidityPoolSlippageUsd: number
  liquidityShortagePenaltyUsd: number
  totalBridgeCostUsd: number
  priceMovementRiskUsd: number
  totalCostIncludingRiskUsd: number
  latencySeconds: number
  poolDepthUsd: number
  utilizationRatio: number
  riskLevel: RiskLevel
  notes: string[]
}

interface BridgeProfile {
  fixedFeeUsd: number
  variableFeeRate: number
  relayerFeeUsd: number
  latencySeconds: number
  sourceGasMultiplier: number
  destinationGasMultiplier: number
  slippageBps: number
  poolDepthMultiplier: number
  shortagePenaltyRate: number
  delayRiskMultiplier: number
}

const BRIDGE_PROFILES: Record<BridgeType, BridgeProfile> = {
  centralized: {
    fixedFeeUsd: 2.5,
    variableFeeRate: 0.0005,
    relayerFeeUsd: 0,
    latencySeconds: 60,
    sourceGasMultiplier: 0,
    destinationGasMultiplier: 0,
    slippageBps: 0.5,
    poolDepthMultiplier: 16,
    shortagePenaltyRate: 0.002,
    delayRiskMultiplier: 0.35,
  },
  layerzero: {
    fixedFeeUsd: 4,
    variableFeeRate: 0.001,
    relayerFeeUsd: 1.25,
    latencySeconds: 180,
    sourceGasMultiplier: 0.55,
    destinationGasMultiplier: 0.25,
    slippageBps: 4,
    poolDepthMultiplier: 0.75,
    shortagePenaltyRate: 0.012,
    delayRiskMultiplier: 0.9,
  },
  wormhole: {
    fixedFeeUsd: 6,
    variableFeeRate: 0.0012,
    relayerFeeUsd: 1.7,
    latencySeconds: 300,
    sourceGasMultiplier: 0.5,
    destinationGasMultiplier: 0.3,
    slippageBps: 5,
    poolDepthMultiplier: 0.65,
    shortagePenaltyRate: 0.014,
    delayRiskMultiplier: 1,
  },
  multichain: {
    fixedFeeUsd: 8,
    variableFeeRate: 0.0015,
    relayerFeeUsd: 2.2,
    latencySeconds: 900,
    sourceGasMultiplier: 0.45,
    destinationGasMultiplier: 0.35,
    slippageBps: 8,
    poolDepthMultiplier: 0.45,
    shortagePenaltyRate: 0.02,
    delayRiskMultiplier: 1.35,
  },
  stargate: {
    fixedFeeUsd: 3.5,
    variableFeeRate: 0.0006,
    relayerFeeUsd: 0.8,
    latencySeconds: 240,
    sourceGasMultiplier: 0.4,
    destinationGasMultiplier: 0.2,
    slippageBps: 3,
    poolDepthMultiplier: 0.95,
    shortagePenaltyRate: 0.01,
    delayRiskMultiplier: 0.8,
  },
}

const CHAIN_GAS_USD: Record<Chain, number> = {
  Ethereum: 18,
  Arbitrum: 0.55,
  Optimism: 0.75,
  Polygon: 0.1,
  'BNB Chain': 0.22,
  Solana: 0.03,
}

const CHAIN_POOL_DEPTH_USD: Record<Chain, number> = {
  Ethereum: 1_200_000,
  Arbitrum: 650_000,
  Optimism: 520_000,
  Polygon: 750_000,
  'BNB Chain': 900_000,
  Solana: 400_000,
}

const MODEL_NOTE =
  'Deterministic mock model: no live bridge, gas, or pool API is connected.'

function clamp(value: number, min: number, max: number) {
  return Math.min(Math.max(value, min), max)
}

function roundUsd(value: number) {
  return Math.round(value * 100) / 100
}

function chainIndex(chain: Chain) {
  return CHAINS.indexOf(chain)
}

function pairComplexity(sourceChain: Chain, destinationChain: Chain) {
  const distance = Math.abs(chainIndex(sourceChain) - chainIndex(destinationChain))
  const ethereumPremium = sourceChain === 'Ethereum' || destinationChain === 'Ethereum' ? 0.15 : 0

  return 1 + distance * 0.07 + ethereumPremium
}

function calculatePoolDepth(
  sourceChain: Chain,
  destinationChain: Chain,
  profile: BridgeProfile,
) {
  const smallerPool = Math.min(
    CHAIN_POOL_DEPTH_USD[sourceChain],
    CHAIN_POOL_DEPTH_USD[destinationChain],
  )
  const pairFactor = 1 - clamp(Math.abs(chainIndex(sourceChain) - chainIndex(destinationChain)) * 0.03, 0, 0.2)

  return Math.round(smallerPool * profile.poolDepthMultiplier * pairFactor)
}

function getBridgeRiskLevel(
  latencySeconds: number,
  utilizationRatio: number,
  totalBridgeCostUsd: number,
  transferAmountUsd: number,
): RiskLevel {
  const feeRatio = transferAmountUsd > 0 ? totalBridgeCostUsd / transferAmountUsd : 1

  if (latencySeconds > 600 || utilizationRatio > 0.25 || feeRatio > 0.025) {
    return 'high'
  }

  if (latencySeconds > 240 || utilizationRatio > 0.12 || feeRatio > 0.01) {
    return 'medium'
  }

  return 'low'
}

export function calculateBridgeCost(input: BridgeCostInput): BridgeCostBreakdown {
  const transferAmountUsd = Math.max(0, input.transferAmountUsd)
  const profile = BRIDGE_PROFILES[input.bridgeType]
  const isCrossChain = input.sourceChain !== input.destinationChain

  if (!isCrossChain) {
    return {
      sourceChain: input.sourceChain,
      destinationChain: input.destinationChain,
      bridgeType: input.bridgeType,
      bridgeLabel: BRIDGE_TYPE_LABELS[input.bridgeType],
      isCrossChain,
      fixedFeeUsd: 0,
      variableFeeUsd: 0,
      sourceGasUsd: 0,
      destinationGasUsd: 0,
      relayerFeeUsd: 0,
      liquidityPoolSlippageUsd: 0,
      liquidityShortagePenaltyUsd: 0,
      totalBridgeCostUsd: 0,
      priceMovementRiskUsd: 0,
      totalCostIncludingRiskUsd: 0,
      latencySeconds: 0,
      poolDepthUsd: CHAIN_POOL_DEPTH_USD[input.sourceChain],
      utilizationRatio: 0,
      riskLevel: 'low',
      notes: [MODEL_NOTE, 'Same-chain route: cross-chain bridge costs are not applied.'],
    }
  }

  const pairFactor = pairComplexity(input.sourceChain, input.destinationChain)
  const fixedFeeUsd = roundUsd(profile.fixedFeeUsd * pairFactor)
  const variableFeeUsd = roundUsd(transferAmountUsd * profile.variableFeeRate * pairFactor)
  const sourceGasUsd = roundUsd(CHAIN_GAS_USD[input.sourceChain] * profile.sourceGasMultiplier * pairFactor)
  const destinationGasUsd = roundUsd(
    CHAIN_GAS_USD[input.destinationChain] * profile.destinationGasMultiplier * pairFactor,
  )
  const relayerFeeUsd = roundUsd(profile.relayerFeeUsd * pairFactor)
  const poolDepthUsd = calculatePoolDepth(input.sourceChain, input.destinationChain, profile)
  const utilizationRatio = poolDepthUsd > 0 ? transferAmountUsd / poolDepthUsd : 1
  const slippageMultiplier = 1 + clamp(utilizationRatio, 0, 1) * 2.5
  const liquidityPoolSlippageUsd = roundUsd(
    transferAmountUsd * (profile.slippageBps / 10_000) * slippageMultiplier,
  )
  const shortageThresholdUsd = poolDepthUsd * 0.2
  const liquidityShortagePenaltyUsd =
    transferAmountUsd > shortageThresholdUsd
      ? roundUsd((transferAmountUsd - shortageThresholdUsd) * profile.shortagePenaltyRate * (1 + utilizationRatio))
      : 0
  const latencySeconds = Math.round(profile.latencySeconds * (0.95 + (pairFactor - 1) * 0.3))
  const volatilityBpsPerMinute = input.volatilityBpsPerMinute ?? 6
  const priceMovementRiskUsd = roundUsd(
    transferAmountUsd *
      (volatilityBpsPerMinute / 10_000) *
      (latencySeconds / 60) *
      profile.delayRiskMultiplier,
  )
  const totalBridgeCostUsd = roundUsd(
    fixedFeeUsd +
      variableFeeUsd +
      sourceGasUsd +
      destinationGasUsd +
      relayerFeeUsd +
      liquidityPoolSlippageUsd +
      liquidityShortagePenaltyUsd,
  )

  return {
    sourceChain: input.sourceChain,
    destinationChain: input.destinationChain,
    bridgeType: input.bridgeType,
    bridgeLabel: BRIDGE_TYPE_LABELS[input.bridgeType],
    isCrossChain,
    fixedFeeUsd,
    variableFeeUsd,
    sourceGasUsd,
    destinationGasUsd,
    relayerFeeUsd,
    liquidityPoolSlippageUsd,
    liquidityShortagePenaltyUsd,
    totalBridgeCostUsd,
    priceMovementRiskUsd,
    totalCostIncludingRiskUsd: roundUsd(totalBridgeCostUsd + priceMovementRiskUsd),
    latencySeconds,
    poolDepthUsd,
    utilizationRatio,
    riskLevel: getBridgeRiskLevel(
      latencySeconds,
      utilizationRatio,
      totalBridgeCostUsd,
      transferAmountUsd,
    ),
    notes: [MODEL_NOTE],
  }
}
