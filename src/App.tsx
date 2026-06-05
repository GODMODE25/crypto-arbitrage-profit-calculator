import { useMemo, useState } from 'react'
import type { ReactNode } from 'react'
import type { LucideIcon } from 'lucide-react'
import {
  AlertTriangle,
  ArrowRightLeft,
  Calculator,
  CheckCircle2,
  ChevronDown,
  CircleDollarSign,
  Database,
  Gauge,
  RefreshCw,
  ShieldAlert,
  Waypoints,
  Wallet,
} from 'lucide-react'
import {
  CHAINS,
  calculateBridgeCost,
} from './engine/bridgeEngine'
import type { BridgeType, Chain, RiskLevel } from './engine/bridgeEngine'
import { calculateProfit } from './engine/profitCalculator'
import { calculateRiskScore } from './engine/riskModel'
import { EXCHANGE_NAMES } from './engine/exchangeDirectory'
import { ASSET_NAMES } from './engine/assetDirectory'

const LIVE_API_URL = import.meta.env.PROD ? '' : 'http://127.0.0.1:8787'

interface TradeState {
  buyExchange: string
  sellExchange: string
  token: string
  inputAmount: number
  amountMode: 'usd' | 'asset'
  buyPriceUsd: number
  sellPriceUsd: number
}

interface FeeState {
  buyExchangeFeePct: number
  sellExchangeFeePct: number
  withdrawalFeeUsd: number
  depositFeeUsd: number
  networkGasFeeUsd: number
  tradeSlippagePct: number
  executionRiskPct: number
}

interface BridgeState {
  withBridging: boolean
  sourceChain: Chain
  destinationChain: Chain
  bridgeType: BridgeType
  transferAmountUsd: number
  volatilityBpsPerMinute: number
}

interface LiveQuoteMarket {
  exchange: string
  symbol: string
  bid?: number
  ask?: number
  last: number
  makerFeeRate?: number
  takerFeeRate?: number
}

interface LiveQuoteResponse {
  provider: string
  scannedAt: string
  buy: {
    found: boolean
    market?: LiveQuoteMarket
    message?: string
  }
  sell: {
    found: boolean
    market?: LiveQuoteMarket
    message?: string
  }
  feeNotes: string[]
}

interface LiveDataState {
  status: 'idle' | 'loading' | 'success' | 'error'
  message: string
  scannedAt?: string
}

function formatUsd(value: number) {
  const digits = Math.abs(value) < 100 ? 2 : 0

  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    maximumFractionDigits: digits,
  }).format(value)
}

function formatPercent(value: number) {
  return `${value.toFixed(2)}%`
}

function formatRatio(value: number) {
  if (!Number.isFinite(value)) {
    return 'Unbounded'
  }

  return `${(value * 100).toFixed(1)}%`
}

function formatDuration(seconds: number) {
  if (seconds <= 0) {
    return '0 sec'
  }

  if (seconds < 60) {
    return `${seconds} sec`
  }

  const minutes = Math.round(seconds / 60)

  return `${minutes} min`
}

function riskText(riskLevel: RiskLevel) {
  if (riskLevel === 'low') {
    return 'Low'
  }

  if (riskLevel === 'medium') {
    return 'Medium'
  }

  return 'High'
}

function parseNumber(value: string) {
  if (value.trim() === '') {
    return 0
  }

  const parsed = Number(value)

  return Number.isFinite(parsed) ? parsed : 0
}

function Panel({
  title,
  icon: Icon,
  meta,
  className,
  children,
}: {
  title: string
  icon: LucideIcon
  meta?: string
  className?: string
  children: ReactNode
}) {
  return (
    <section className={`panel ${className ?? ''}`.trim()}>
      <div className="panel-heading">
        <div className="panel-title">
          <Icon aria-hidden="true" size={18} />
          <h2>{title}</h2>
        </div>
        {meta ? <span>{meta}</span> : null}
      </div>
      {children}
    </section>
  )
}

function NumberField({
  label,
  value,
  onChange,
  suffix,
  step = 0.01,
}: {
  label: string
  value: number
  onChange: (value: number) => void
  suffix?: string
  step?: number
}) {
  return (
    <label className="field">
      <span>{label}</span>
      <div className="field-control">
        <input
          type="number"
          value={Number.isFinite(value) ? value : 0}
          min="0"
          step={step}
          onChange={(event) => onChange(parseNumber(event.currentTarget.value))}
        />
        {suffix ? <em>{suffix}</em> : null}
      </div>
    </label>
  )
}

function SelectField<T extends string>({
  label,
  value,
  options,
  onChange,
  labels,
}: {
  label: string
  value: T
  options: readonly T[]
  onChange: (value: T) => void
  labels?: Partial<Record<T, string>>
}) {
  return (
    <label className="field">
      <span>{label}</span>
      <select value={value} onChange={(event) => onChange(event.currentTarget.value as T)}>
        {options.map((option) => (
          <option key={option} value={option}>
            {labels?.[option] ?? option}
          </option>
        ))}
      </select>
    </label>
  )
}

function Metric({
  label,
  value,
  tone,
}: {
  label: string
  value: ReactNode
  tone?: 'positive' | 'negative' | 'warning'
}) {
  return (
    <div className={`metric ${tone ?? ''}`}>
      <span>{label}</span>
      <strong>{value}</strong>
    </div>
  )
}

function BreakdownRow({
  label,
  value,
  muted,
}: {
  label: string
  value: string
  muted?: boolean
}) {
  return (
    <div className={`breakdown-row ${muted ? 'muted' : ''}`}>
      <span>{label}</span>
      <strong>{value}</strong>
    </div>
  )
}

function FactorBar({ label, value }: { label: string; value: number }) {
  return (
    <div className="factor-row">
      <span>{label}</span>
      <div className="factor-track" aria-hidden="true">
        <div style={{ width: `${value}%` }} />
      </div>
      <strong>{value}</strong>
    </div>
  )
}



function App() {
  const [trade, setTrade] = useState<TradeState>({
    buyExchange: 'Binance',
    sellExchange: 'Bybit',
    token: 'ETH',
    inputAmount: 50,
    amountMode: 'usd',
    buyPriceUsd: 3740,
    sellPriceUsd: 3798,
  })
  const [fees, setFees] = useState<FeeState>({
    buyExchangeFeePct: 0.1,
    sellExchangeFeePct: 0.1,
    withdrawalFeeUsd: 5,
    depositFeeUsd: 0,
    networkGasFeeUsd: 8,
    tradeSlippagePct: 0.15,
    executionRiskPct: 0.08,
  })
  const [bridge, setBridge] = useState<BridgeState>({
    withBridging: false,
    sourceChain: 'Ethereum',
    destinationChain: 'Arbitrum',
    bridgeType: 'stargate',
    transferAmountUsd: 4675,
    volatilityBpsPerMinute: 6,
  })
  const [liveData, setLiveData] = useState<LiveDataState>({
    status: 'idle',
    message: 'Manual values active. Sync can populate prices and public trading fees.',
  })

  const derivedAssetAmount = useMemo(() => {
    if (trade.amountMode === 'usd') {
      return trade.buyPriceUsd > 0 ? trade.inputAmount / trade.buyPriceUsd : 0
    }
    return trade.inputAmount
  }, [trade.amountMode, trade.inputAmount, trade.buyPriceUsd])

  const totalUsdValue = useMemo(() => {
    return trade.amountMode === 'usd' ? trade.inputAmount : derivedAssetAmount * trade.buyPriceUsd
  }, [trade.amountMode, trade.inputAmount, derivedAssetAmount, trade.buyPriceUsd])

  const feeSettings = useMemo(
    () => ({
      buyExchangeFeeRate: fees.buyExchangeFeePct / 100,
      sellExchangeFeeRate: fees.sellExchangeFeePct / 100,
      withdrawalFeeUsd: fees.withdrawalFeeUsd,
      depositFeeUsd: fees.depositFeeUsd,
      networkGasFeeUsd: fees.networkGasFeeUsd,
      tradeSlippageRate: fees.tradeSlippagePct / 100,
      executionRiskRate: fees.executionRiskPct / 100,
    }),
    [fees],
  )
  const selectedBridgeCost = useMemo(
    () =>
      calculateBridgeCost({
        sourceChain: bridge.sourceChain,
        destinationChain: bridge.destinationChain,
        bridgeType: bridge.bridgeType,
        transferAmountUsd: bridge.transferAmountUsd,
        volatilityBpsPerMinute: bridge.volatilityBpsPerMinute,
      }),
    [bridge],
  )
  const profit = useMemo(
    () =>
      calculateProfit({
        assetAmount: derivedAssetAmount,
        buyPriceUsd: trade.buyPriceUsd,
        sellPriceUsd: trade.sellPriceUsd,
        fees: feeSettings,
        withBridging: bridge.withBridging,
        bridgeCost: selectedBridgeCost,
      }),
    [bridge.withBridging, feeSettings, selectedBridgeCost, trade, derivedAssetAmount],
  )
  const risk = useMemo(
    () =>
      calculateRiskScore({
        profit,
        bridgeCost: selectedBridgeCost,
        withBridging: bridge.withBridging,
        transferAmountUsd: bridge.transferAmountUsd,
      }),
    [bridge.transferAmountUsd, bridge.withBridging, profit, selectedBridgeCost],
  )


  const updateTrade = <K extends keyof TradeState>(key: K, value: TradeState[K]) => {
    setTrade((current) => ({ ...current, [key]: value }))
  }
  const updateFees = <K extends keyof FeeState>(key: K, value: FeeState[K]) => {
    setFees((current) => ({ ...current, [key]: value }))
  }
  const updateBridge = <K extends keyof BridgeState>(key: K, value: BridgeState[K]) => {
    setBridge((current) => ({ ...current, [key]: value }))
  }

  const swapExchanges = () => {
    setTrade((current) => ({
      ...current,
      buyExchange: current.sellExchange,
      sellExchange: current.buyExchange,
    }))
  }

  const syncLiveQuote = async () => {
    setLiveData({
      status: 'loading',
      message: `Scanning ${trade.buyExchange} and ${trade.sellExchange} for ${trade.token}...`,
    })

    try {
      const params = new URLSearchParams({
        buyExchange: trade.buyExchange,
        sellExchange: trade.sellExchange,
        base: trade.token,
      })
      const response = await fetch(`${LIVE_API_URL}/api/quote?${params.toString()}`)

      if (!response.ok) {
        throw new Error(`Provider returned HTTP ${response.status}`)
      }

      const data = (await response.json()) as LiveQuoteResponse
      const buyPrice = data.buy.market?.ask ?? data.buy.market?.last
      const sellPrice = data.sell.market?.bid ?? data.sell.market?.last

      if (!data.buy.found || !data.sell.found || !buyPrice || !sellPrice) {
        throw new Error(data.buy.message ?? data.sell.message ?? 'No matching live markets found.')
      }

      const buyMarket = data.buy.market
      const sellMarket = data.sell.market

      if (!buyMarket || !sellMarket) {
        throw new Error('Live provider returned an incomplete market payload.')
      }

      setTrade((current) => ({
        ...current,
        buyPriceUsd: buyPrice,
        sellPriceUsd: sellPrice,
      }))
      setFees((current) => {
        const updated = { ...current }

        if (buyMarket.takerFeeRate !== undefined) {
          updated.buyExchangeFeePct = buyMarket.takerFeeRate * 100
        }

        if (sellMarket.takerFeeRate !== undefined) {
          updated.sellExchangeFeePct = sellMarket.takerFeeRate * 100
        }

        // Apply withdrawal / network fees if the server provided them
        const buyExtra = (data.buy as Record<string, unknown>)
        const sellExtra = (data.sell as Record<string, unknown>)

        updated.withdrawalFeeUsd = typeof buyExtra.withdrawalFeeUsd === 'number' ? buyExtra.withdrawalFeeUsd : 0
        updated.depositFeeUsd = typeof sellExtra.depositFeeUsd === 'number' ? sellExtra.depositFeeUsd : 0
        updated.networkGasFeeUsd = typeof buyExtra.networkEstimateUsd === 'number' ? buyExtra.networkEstimateUsd : 0

        return updated
      })
      setLiveData({
        status: 'success',
        scannedAt: data.scannedAt,
        message: `${buyMarket.symbol} @ ${buyMarket.exchange} and ${sellMarket.symbol} @ ${sellMarket.exchange} synced via ${data.provider}.`,
      })
    } catch (error) {
      let errorMessage = error instanceof Error ? error.message : 'Unable to sync live data.'
      
      if (errorMessage.includes('Failed to fetch') || errorMessage.includes('Load failed')) {
        errorMessage = 'Failed to connect to backend. Is live-data-server.mjs running?'
      }

      setTrade((current) => ({
        ...current,
        buyPriceUsd: 0,
        sellPriceUsd: 0,
      }))
      setFees((current) => ({
        ...current,
        withdrawalFeeUsd: 0,
        depositFeeUsd: 0,
        networkGasFeeUsd: 0,
      }))

      setLiveData({
        status: 'error',
        message: errorMessage,
      })
    }
  }

  const profitTone = profit.effectiveProfitUsd >= 0 ? 'positive' : 'negative'
  const noGoActive = risk.band === 'avoid'

  return (
    <div className="app-shell">
      <header className="topbar">
        <div>
          <p className="eyebrow">Live market provider + manual cost overrides</p>
          <h1>Crypto Arbitrage Profit Calculator</h1>
        </div>
        <div className={`score-pill ${risk.band}`}>
          <Gauge aria-hidden="true" size={18} />
          <span>{risk.score}</span>
          <strong>{risk.label}</strong>
        </div>
      </header>

      <main className="dashboard-grid">
        <Panel
          title="Trade Setup"
          icon={ArrowRightLeft}
          meta={`${trade.token} route`}
          className="layout-trade"
        >
          <div className={`live-strip ${liveData.status}`}>
            <div>
              <Database aria-hidden="true" size={16} />
              <span>{liveData.message}</span>
            </div>
            <button type="button" onClick={syncLiveQuote} disabled={liveData.status === 'loading'}>
              <RefreshCw aria-hidden="true" size={15} />
              Sync
            </button>
          </div>

          <div className="form-grid two">
            <div className="exchange-row">
              <label className="field">
                <span>Buy exchange</span>
                <div className="field-control">
                  <input
                    list="buy-exchange-list"
                    value={trade.buyExchange}
                    onChange={(e) => updateTrade('buyExchange', e.currentTarget.value)}
                    placeholder="Type to search..."
                  />
                  <datalist id="buy-exchange-list">
                    {EXCHANGE_NAMES.map((name) => (
                      <option key={name} value={name} />
                    ))}
                  </datalist>
                </div>
              </label>

              <button
                type="button"
                className="swap-btn"
                onClick={swapExchanges}
                title="Swap exchanges"
              >
                <ArrowRightLeft aria-hidden="true" size={16} />
              </button>

              <label className="field">
                <span>Sell exchange</span>
                <div className="field-control">
                  <input
                    list="sell-exchange-list"
                    value={trade.sellExchange}
                    onChange={(e) => updateTrade('sellExchange', e.currentTarget.value)}
                    placeholder="Type to search..."
                  />
                  <datalist id="sell-exchange-list">
                    {EXCHANGE_NAMES.map((name) => (
                      <option key={name} value={name} />
                    ))}
                  </datalist>
                </div>
              </label>
            </div>
            <label className="field">
              <span>Asset</span>
              <div className="field-control">
                <input
                  list="asset-list"
                  value={trade.token}
                  onChange={(e) => updateTrade('token', e.currentTarget.value.toUpperCase())}
                  placeholder="Type to search..."
                />
                <datalist id="asset-list">
                  {ASSET_NAMES.map((name) => (
                    <option key={name} value={name} />
                  ))}
                </datalist>
              </div>
            </label>
            
            <label className="field">
              <span>Amount</span>
              <div className="amount-input-group">
                <input
                  type="number"
                  value={Number.isFinite(trade.inputAmount) ? trade.inputAmount : 0}
                  min="0"
                  step="0.0001"
                  onChange={(event) => updateTrade('inputAmount', parseNumber(event.currentTarget.value))}
                />
                <select 
                  value={trade.amountMode} 
                  onChange={(event) => updateTrade('amountMode', event.currentTarget.value as 'usd' | 'asset')}
                >
                  <option value="usd">USDT</option>
                  <option value="asset">{trade.token}</option>
                </select>
              </div>
            </label>
            <NumberField
              label="Buy price"
              value={trade.buyPriceUsd}
              onChange={(value) => updateTrade('buyPriceUsd', value)}
              suffix="USD"
            />
            <NumberField
              label="Sell price"
              value={trade.sellPriceUsd}
              onChange={(value) => updateTrade('sellPriceUsd', value)}
              suffix="USD"
            />
          </div>
        </Panel>

        <Panel title="Result Summary" icon={Calculator} className="result-panel layout-result">
          <div className="metric-grid result-metrics">
            <Metric label="Gross profit" value={formatUsd(profit.grossProfitUsd)} />
            <Metric
              label="True net profit"
              value={formatUsd(profit.netProfitUsd)}
              tone={profit.netProfitUsd >= 0 ? 'positive' : 'negative'}
            />
            <Metric
              label="Effective profit"
              value={
                <>
                  {formatUsd(profit.effectiveProfitUsd)} <span className="text-white">per {formatUsd(totalUsdValue).replace('.00', '')} USDT</span>
                </>
              }
              tone={profitTone}
            />
            <Metric label="Fee-to-profit" value={formatRatio(profit.feeToProfitRatio)} />
            <Metric label="Profit margin" value={formatPercent(profit.profitMarginPct)} tone={profitTone} />
            <Metric label="Total cost" value={formatUsd(profit.totalCostIncludingRiskUsd)} />
          </div>
        </Panel>

        <Panel title="Cost Ledger" icon={CircleDollarSign} meta="Non-bridge fees" className="layout-cost">
          <div className="breakdown">
            <BreakdownRow
              label="Buy exchange fee"
              value={formatUsd(profit.feeBreakdown.buyExchangeFeeUsd)}
            />
            <BreakdownRow
              label="Sell exchange fee"
              value={formatUsd(profit.feeBreakdown.sellExchangeFeeUsd)}
            />
            <BreakdownRow label="Withdrawal fee" value={formatUsd(profit.feeBreakdown.withdrawalFeeUsd)} />
            <BreakdownRow label="Deposit fee" value={formatUsd(profit.feeBreakdown.depositFeeUsd)} />
            <BreakdownRow label="Network gas" value={formatUsd(profit.feeBreakdown.networkGasFeeUsd)} />
            <BreakdownRow label="Trade slippage" value={formatUsd(profit.feeBreakdown.tradeSlippageUsd)} />
            <BreakdownRow
              label="Execution risk"
              value={formatUsd(profit.feeBreakdown.executionRiskAdjustmentUsd)}
            />
            <BreakdownRow label="Total non-bridge fees" value={formatUsd(profit.feeBreakdown.totalFeesUsd)} />
          </div>
        </Panel>

        <Panel title="Fee Stack" icon={Wallet} meta="Exchange + network" className="layout-fees">
          <div className="form-grid two">
            <NumberField
              label="Buy fee"
              value={fees.buyExchangeFeePct}
              onChange={(value) => updateFees('buyExchangeFeePct', value)}
              suffix="%"
            />
            <NumberField
              label="Sell fee"
              value={fees.sellExchangeFeePct}
              onChange={(value) => updateFees('sellExchangeFeePct', value)}
              suffix="%"
            />
            <NumberField
              label="Withdrawal fee"
              value={fees.withdrawalFeeUsd}
              onChange={(value) => updateFees('withdrawalFeeUsd', value)}
              suffix="USD"
            />
            <NumberField
              label="Deposit fee"
              value={fees.depositFeeUsd}
              onChange={(value) => updateFees('depositFeeUsd', value)}
              suffix="USD"
            />
            <NumberField
              label="Network gas"
              value={fees.networkGasFeeUsd}
              onChange={(value) => updateFees('networkGasFeeUsd', value)}
              suffix="USD"
            />
            <NumberField
              label="Trade slippage"
              value={fees.tradeSlippagePct}
              onChange={(value) => updateFees('tradeSlippagePct', value)}
              suffix="%"
            />
            <NumberField
              label="Execution risk"
              value={fees.executionRiskPct}
              onChange={(value) => updateFees('executionRiskPct', value)}
              suffix="%"
            />
          </div>
        </Panel>

        <Panel title="Viability" icon={ShieldAlert} meta={noGoActive ? '● No-go active' : '● No-go clear'} className={`layout-viability ${noGoActive ? 'viability-nogo' : 'viability-clear'}`}>
          <div className={`viability-band ${risk.band}`}>
            <div>
              <span>Arbitrage viability</span>
              <strong>{risk.score}/100</strong>
            </div>
            <p>{risk.explanation}</p>
          </div>

          <div className="factor-list">
            <FactorBar label="Profit margin" value={risk.factorScores.profitMargin} />
            <FactorBar label="Liquidity depth" value={risk.factorScores.liquidityDepth} />
            <FactorBar label="Bridge delay" value={risk.factorScores.bridgeDelay} />
            <FactorBar label="Fee-to-profit" value={risk.factorScores.feeToProfit} />
          </div>

          <ul className="warning-list">
            {risk.warnings.length > 0 ? (
              risk.warnings.map((warning) => (
                <li key={warning}>
                  <AlertTriangle aria-hidden="true" size={16} />
                  {warning}
                </li>
              ))
            ) : (
              <li>
                <CheckCircle2 aria-hidden="true" size={16} />
                Opportunity clears the modeled no-go checks.
              </li>
            )}
          </ul>
        </Panel>

        <Panel
          title="Bridge Module"
          icon={Waypoints}
          meta={bridge.withBridging ? 'Expanded' : 'Collapsed'}
          className="bridge-panel layout-bridge"
        >
          <div className="toggle-row" role="group" aria-label="Bridge mode">
            <button
              type="button"
              className={bridge.withBridging ? 'active' : ''}
              onClick={() => updateBridge('withBridging', true)}
            >
              <Waypoints aria-hidden="true" size={16} />
              With bridge
            </button>
            <button
              type="button"
              className={!bridge.withBridging ? 'active' : ''}
              onClick={() => updateBridge('withBridging', false)}
            >
              <Wallet aria-hidden="true" size={16} />
              No bridge
            </button>
          </div>

          {bridge.withBridging ? (
            <div className="bridge-dropdown">
              <div className="bridge-open-label">
                <ChevronDown aria-hidden="true" size={16} />
                <span>Bridge details</span>
              </div>

              <div className="form-grid two">
                <SelectField
                  label="Source chain"
                  value={bridge.sourceChain}
                  options={CHAINS}
                  onChange={(value) => updateBridge('sourceChain', value)}
                />
                <SelectField
                  label="Destination chain"
                  value={bridge.destinationChain}
                  options={CHAINS}
                  onChange={(value) => updateBridge('destinationChain', value)}
                />

                <NumberField
                  label="Transfer amount"
                  value={bridge.transferAmountUsd}
                  onChange={(value) => updateBridge('transferAmountUsd', value)}
                  suffix="USD"
                />
                <NumberField
                  label="Drift volatility"
                  value={bridge.volatilityBpsPerMinute}
                  onChange={(value) => updateBridge('volatilityBpsPerMinute', value)}
                  suffix="bps/min"
                />
              </div>

              <div className="metric-grid three bridge-metrics">
                <Metric label="Bridge cost" value={formatUsd(selectedBridgeCost.totalBridgeCostUsd)} />
                <Metric label="Time estimate" value={formatDuration(selectedBridgeCost.latencySeconds)} />
                <Metric
                  label="Bridge risk"
                  value={riskText(selectedBridgeCost.riskLevel)}
                  tone={
                    selectedBridgeCost.riskLevel === 'high'
                      ? 'negative'
                      : selectedBridgeCost.riskLevel === 'medium'
                        ? 'warning'
                        : 'positive'
                  }
                />
              </div>

              <div className="breakdown compact">
                <BreakdownRow label="Fixed bridge fee" value={formatUsd(selectedBridgeCost.fixedFeeUsd)} />
                <BreakdownRow label="Variable bridge fee" value={formatUsd(selectedBridgeCost.variableFeeUsd)} />
                <BreakdownRow label="Source chain gas" value={formatUsd(selectedBridgeCost.sourceGasUsd)} />
                <BreakdownRow
                  label="Destination chain gas"
                  value={formatUsd(selectedBridgeCost.destinationGasUsd)}
                />
                <BreakdownRow label="Relayer fee" value={formatUsd(selectedBridgeCost.relayerFeeUsd)} />
                <BreakdownRow
                  label="Pool slippage"
                  value={formatUsd(selectedBridgeCost.liquidityPoolSlippageUsd)}
                />
                <BreakdownRow
                  label="Liquidity penalty"
                  value={formatUsd(selectedBridgeCost.liquidityShortagePenaltyUsd)}
                />
                <BreakdownRow
                  label="Price drift risk"
                  value={formatUsd(selectedBridgeCost.priceMovementRiskUsd)}
                  muted
                />
                <BreakdownRow
                  label="Cost including drift"
                  value={formatUsd(selectedBridgeCost.totalCostIncludingRiskUsd)}
                />
              </div>
              <p className="model-note">{selectedBridgeCost.notes.join(' ')}</p>
            </div>
          ) : (
            <div className="bridge-collapsed">
              <ChevronDown aria-hidden="true" size={17} />
              <span>Bridge costs are excluded from the active calculation.</span>
            </div>
          )}
        </Panel>
      </main>
    </div>
  )
}

export default App
