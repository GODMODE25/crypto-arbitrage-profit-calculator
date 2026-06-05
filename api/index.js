import cors from 'cors'
import express from 'express'
import ccxt from 'ccxt'

const PORT = Number(process.env.LIVE_DATA_PORT ?? 8787)
const CACHE_TTL_MS = Number(process.env.LIVE_DATA_CACHE_TTL_MS ?? 60_000)
const DEFAULT_QUOTES = ['USDT', 'USD', 'USDC']

const SUPPORTED_EXCHANGES = {
  Binance: { id: 'binance', label: 'Binance' },
  Coinbase: { id: 'coinbase', label: 'Coinbase' },
  Kraken: { id: 'kraken', label: 'Kraken' },
  OKX: { id: 'okx', label: 'OKX' },
  Bybit: { id: 'bybit', label: 'Bybit' },
  KuCoin: { id: 'kucoin', label: 'KuCoin' },
}

/** Build a lookup table of all CCXT exchange IDs → labels. */
const CCXT_ID_MAP = new Map()
for (const id of ccxt.exchanges) {
  try {
    const instance = new ccxt[id]()
    CCXT_ID_MAP.set(id, instance.name ?? id)
  } catch {
    CCXT_ID_MAP.set(id, id)
  }
}

const app = express()
const snapshotCache = new Map()
const marketCache = new Map()

app.use(cors())

function normalizeExchangeName(name) {
  const input = String(name).trim()

  // 1. Check the legacy dictionary first (exact match)
  const legacyMatch = Object.values(SUPPORTED_EXCHANGES).find(
    (exchange) =>
      exchange.label.toLowerCase() === input.toLowerCase() ||
      exchange.id.toLowerCase() === input.toLowerCase(),
  )

  if (legacyMatch) {
    return legacyMatch
  }

  // 2. Try to resolve against the full CCXT exchange list
  const lowerInput = input.toLowerCase()

  // Direct ID match
  if (CCXT_ID_MAP.has(lowerInput)) {
    return { id: lowerInput, label: CCXT_ID_MAP.get(lowerInput) }
  }

  // Name match (display label → id)
  for (const [id, label] of CCXT_ID_MAP.entries()) {
    if (label.toLowerCase() === lowerInput) {
      return { id, label }
    }
  }

  // 3. Fall back to treating input as a CCXT ID directly
  if (ccxt[lowerInput]) {
    return { id: lowerInput, label: input }
  }

  // 4. Last resort: default to Binance
  return SUPPORTED_EXCHANGES.Binance
}

function createExchangeClient(exchangeId) {
  const ExchangeCtor = ccxt[exchangeId]

  if (!ExchangeCtor) {
    throw new Error(`Unsupported exchange: ${exchangeId}`)
  }

  return new ExchangeCtor({
    enableRateLimit: true,
    timeout: 15_000,
  })
}

async function getExchangeMarkets(exchangeInput) {
  const exchangeMeta = normalizeExchangeName(exchangeInput)
  const cached = marketCache.get(exchangeMeta.id)

  if (cached && Date.now() - cached.scannedAtMs < CACHE_TTL_MS * 5) {
    return cached
  }

  const client = createExchangeClient(exchangeMeta.id)
  const marketsBySymbol = await client.loadMarkets()
  const markets = Object.values(marketsBySymbol)
  const cacheEntry = {
    exchangeMeta,
    client,
    markets,
    marketsBySymbol,
    scannedAtMs: Date.now(),
  }

  marketCache.set(exchangeMeta.id, cacheEntry)

  return cacheEntry
}

function isUsdQuotedMarket(market) {
  return (
    market &&
    market.symbol &&
    DEFAULT_QUOTES.includes(market.quote) &&
    market.active !== false &&
    market.spot !== false
  )
}

function safeNumber(value) {
  return Number.isFinite(Number(value)) ? Number(value) : undefined
}

function pickLastPrice(ticker) {
  return safeNumber(ticker?.last) ?? safeNumber(ticker?.close) ?? safeNumber(ticker?.bid) ?? safeNumber(ticker?.ask)
}

function normalizeTicker(exchangeLabel, market, ticker) {
  const last = pickLastPrice(ticker)

  if (!last) {
    return undefined
  }

  return {
    exchange: exchangeLabel,
    symbol: market.symbol,
    base: market.base,
    quote: market.quote,
    bid: safeNumber(ticker?.bid),
    ask: safeNumber(ticker?.ask),
    last,
    makerFeeRate: safeNumber(market.maker),
    takerFeeRate: safeNumber(market.taker),
    timestamp: ticker?.timestamp,
  }
}

function findMarket(markets, base, quotePreference = DEFAULT_QUOTES) {
  const normalizedBase = String(base).toUpperCase()

  for (const quote of quotePreference) {
    const direct = markets.find(
      (market) =>
        market.base === normalizedBase &&
        market.quote === quote &&
        market.active !== false &&
        market.spot !== false,
    )

    if (direct) {
      return direct
    }
  }

  return markets.find(
    (market) =>
      market.base === normalizedBase &&
      DEFAULT_QUOTES.includes(market.quote) &&
      market.active !== false &&
      market.spot !== false,
  )
}

async function getExchangeSnapshot(exchangeInput) {
  const exchangeMeta = normalizeExchangeName(exchangeInput)
  const cached = snapshotCache.get(exchangeMeta.id)

  if (cached && Date.now() - cached.scannedAtMs < CACHE_TTL_MS) {
    return cached.snapshot
  }

  const { client, markets } = await getExchangeMarkets(exchangeMeta.label)
  const usdMarkets = markets.filter(isUsdQuotedMarket)
  let tickers = {}
  let tickerMode = 'bulk'

  if (client.has.fetchTickers) {
    try {
      tickers = await client.fetchTickers(usdMarkets.map((market) => market.symbol))
    } catch {
      tickerMode = 'sampled-after-bulk-failure'
      const sampledMarkets = usdMarkets.slice(0, 75)

      for (const market of sampledMarkets) {
        try {
          tickers[market.symbol] = await client.fetchTicker(market.symbol)
        } catch {
          // Per-symbol failures are expected across heterogeneous exchanges.
        }
      }
    }
  } else {
    tickerMode = 'sampled'
    const sampledMarkets = usdMarkets.slice(0, 75)

    for (const market of sampledMarkets) {
      try {
        tickers[market.symbol] = await client.fetchTicker(market.symbol)
      } catch {
        // Per-symbol failures are expected across heterogeneous exchanges.
      }
    }
  }

  const normalizedTickers = usdMarkets
    .map((market) => normalizeTicker(exchangeMeta.label, market, tickers[market.symbol]))
    .filter(Boolean)

  const snapshot = {
    exchange: exchangeMeta.label,
    exchangeId: exchangeMeta.id,
    scannedAt: new Date().toISOString(),
    tickerMode,
    marketCount: usdMarkets.length,
    tickerCount: normalizedTickers.length,
    tickers: normalizedTickers,
    providerNotes: [
      'Market and ticker data supplied by CCXT exchange adapters.',
      'Maker/taker fee rates are read from exchange market metadata when exposed publicly.',
      'Deposit, withdrawal, and account-tier fees may require authenticated exchange APIs.',
    ],
  }

  snapshotCache.set(exchangeMeta.id, {
    scannedAtMs: Date.now(),
    snapshot,
  })

  return snapshot
}

async function getQuote(exchangeInput, base) {
  const exchangeMeta = normalizeExchangeName(exchangeInput)
  const { client, markets } = await getExchangeMarkets(exchangeMeta.label)
  const market = findMarket(markets, base)

  if (!market) {
    return {
      exchange: exchangeMeta.label,
      found: false,
      message: `${String(base).toUpperCase()} was not found in USD/USDT/USDC markets on ${exchangeMeta.label}.`,
    }
  }

  const ticker = await client.fetchTicker(market.symbol)
  const normalized = normalizeTicker(exchangeMeta.label, market, ticker)

  if (!normalized) {
    return {
      exchange: exchangeMeta.label,
      found: false,
      message: `${market.symbol} returned no usable live price on ${exchangeMeta.label}.`,
    }
  }

  // Attempt to fetch withdrawal / network fee for this token
  let withdrawalFeeUsd = undefined
  let networkEstimateUsd = undefined

  try {
    if (client.has.fetchCurrencies) {
      const currencies = await client.fetchCurrencies()
      const currencyInfo = currencies?.[String(base).toUpperCase()]

      if (currencyInfo) {
        const fee = safeNumber(currencyInfo.fee)
        const lastPrice = pickLastPrice(ticker)

        if (fee !== undefined && lastPrice) {
          // fee is in token units, convert to USD
          withdrawalFeeUsd = Math.round(fee * lastPrice * 100) / 100
        } else if (fee !== undefined) {
          // Can't convert, pass the raw token fee as-is (caller can interpret)
          withdrawalFeeUsd = fee
        }

        // Some exchanges expose network fee separately
        const networks = currencyInfo.networks ?? currencyInfo.info?.networks
        if (networks && typeof networks === 'object') {
          const networkValues = Object.values(networks)
          const cheapest = networkValues
            .map((n) => safeNumber(n.fee ?? n.withdrawFee))
            .filter((v) => v !== undefined)
            .sort((a, b) => a - b)[0]

          if (cheapest !== undefined && lastPrice) {
            networkEstimateUsd = Math.round(cheapest * lastPrice * 100) / 100
          }
        }
      }
    }
  } catch {
    // Withdrawal fee fetch is best-effort; many exchanges require auth.
  }

  return {
    exchange: exchangeMeta.label,
    found: true,
    market: normalized,
    withdrawalFeeUsd,
    networkEstimateUsd,
    snapshotMeta: {
      scannedAt: new Date().toISOString(),
      marketCount: markets.length,
      tickerCount: 1,
      tickerMode: 'single-pair',
    },
  }
}

app.get('/api/exchanges', (_request, response) => {
  response.json({
    exchanges: Object.values(SUPPORTED_EXCHANGES),
    cacheTtlMs: CACHE_TTL_MS,
    provider: 'ccxt',
  })
})

app.get('/api/snapshot', async (request, response) => {
  try {
    const exchanges = String(request.query.exchanges ?? Object.keys(SUPPORTED_EXCHANGES).join(','))
      .split(',')
      .map((item) => item.trim())
      .filter(Boolean)
    const snapshots = []

    for (const exchange of exchanges) {
      try {
        snapshots.push(await getExchangeSnapshot(exchange))
      } catch (error) {
        const exchangeMeta = normalizeExchangeName(exchange)

        snapshots.push({
          exchange: exchangeMeta.label,
          exchangeId: exchangeMeta.id,
          scannedAt: new Date().toISOString(),
          tickerMode: 'failed',
          marketCount: 0,
          tickerCount: 0,
          tickers: [],
          error: error instanceof Error ? error.message : 'Exchange scan failed.',
        })
      }
    }

    response.json({
      provider: 'ccxt',
      cacheTtlMs: CACHE_TTL_MS,
      scannedAt: new Date().toISOString(),
      snapshots,
    })
  } catch (error) {
    response.status(502).json({
      error: error instanceof Error ? error.message : 'Unable to scan exchange data.',
    })
  }
})

app.get('/api/quote', async (request, response) => {
  try {
    const base = String(request.query.base ?? 'ETH').toUpperCase()
    const buyExchange = String(request.query.buyExchange ?? 'Binance')
    const sellExchange = String(request.query.sellExchange ?? 'Kraken')
    const [buyQuote, sellQuote] = await Promise.all([
      getQuote(buyExchange, base).catch((error) => ({
        exchange: normalizeExchangeName(buyExchange).label,
        found: false,
        message: error instanceof Error ? error.message : 'Buy exchange quote failed.',
      })),
      getQuote(sellExchange, base).catch((error) => ({
        exchange: normalizeExchangeName(sellExchange).label,
        found: false,
        message: error instanceof Error ? error.message : 'Sell exchange quote failed.',
      })),
    ])

    response.json({
      provider: 'ccxt',
      base,
      quotePriority: DEFAULT_QUOTES,
      scannedAt: new Date().toISOString(),
      buy: buyQuote,
      sell: sellQuote,
      feeNotes: [
        'Trading fee rates are public only when the exchange exposes them in market metadata.',
        'Withdrawal/deposit/network fees stay editable because many exchanges require authenticated or account-tier APIs.',
      ],
    })
  } catch (error) {
    response.status(502).json({
      error: error instanceof Error ? error.message : 'Unable to fetch live quote.',
    })
  }
})

if (process.env.NODE_ENV !== 'production' && !process.env.VERCEL) {
  app.listen(PORT, '127.0.0.1', () => {
    console.log(`Live data API listening on http://127.0.0.1:${PORT}`)
  })
}

export default app
