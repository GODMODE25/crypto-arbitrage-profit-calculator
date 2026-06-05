#!/usr/bin/env node

/**
 * generate-exchanges.mjs
 *
 * Fetches the full list of exchanges from CoinGecko's free API and
 * cross-references against the locally-installed CCXT library.
 * Writes / overwrites `src/engine/exchangeDirectory.ts`.
 *
 * Usage:
 *   node scripts/generate-exchanges.mjs
 */

import { writeFileSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = dirname(fileURLToPath(import.meta.url))
const OUTPUT_PATH = join(__dirname, '..', 'src', 'engine', 'exchangeDirectory.ts')

async function fetchCoinGeckoExchanges() {
  console.log('  Fetching CoinGecko exchange list...')

  try {
    const response = await fetch('https://api.coingecko.com/api/v3/exchanges/list')

    if (!response.ok) {
      throw new Error(`CoinGecko API returned HTTP ${response.status}`)
    }

    const data = await response.json()

    console.log(`  CoinGecko returned ${data.length} exchanges.`)

    return data // Array of { id, name }
  } catch (error) {
    console.warn(`  CoinGecko fetch failed: ${error.message}. Continuing with CCXT only.`)

    return []
  }
}

async function getCcxtExchanges() {
  console.log('  Loading CCXT exchange list...')

  const ccxt = await import('ccxt')
  const ids = ccxt.default?.exchanges ?? ccxt.exchanges ?? []
  const result = []

  for (const id of ids) {
    try {
      const Ctor = ccxt.default?.[id] ?? ccxt[id]
      const instance = new Ctor()

      result.push({ id, name: instance.name ?? id })
    } catch {
      result.push({ id, name: id })
    }
  }

  console.log(`  CCXT supports ${result.length} exchanges.`)

  return result
}

function classifyExchange(id, name) {
  const dexKeywords = [
    'hyperliquid', 'dydx', 'aftermath', 'apex', 'arkham',
    'derive', 'lighter', 'paradex', 'pacifica', 'uniswap',
    'sushiswap', 'pancakeswap', 'curve', 'balancer',
  ]

  return dexKeywords.some((kw) => id.includes(kw)) ? 'dex' : 'cex'
}

function shouldExclude(id) {
  // Exclude futures-only or regional variants that duplicate a parent
  const excludePatterns = [
    'binancecoinm', 'binanceusdm', 'krakenfutures', 'kucoinfutures',
    'bybiteu', 'coinbaseinternational', 'coinbaseadvanced',
    'myokx', 'okxus', 'woofipro', 'huobi', 'gateio',
    'modetrade', 'hibachi', 'aster',
  ]

  return excludePatterns.includes(id)
}

function generateTypeScript(entries, geckoCount, ccxtCount) {
  const dateStr = new Date().toISOString().slice(0, 10)

  const escapeQuote = (str) => str.replace(/'/g, "\\'")

  const lines = entries.map((e) => {
    const safeLabel = escapeQuote(e.label)
    const safeId = escapeQuote(e.id)
    
    const padLabel = `'${safeLabel}'`.padEnd(26)
    const padId = `'${safeId}'`.padEnd(24)
    const padDispLabel = `'${safeLabel}'`.padEnd(24)

    return `  ${padLabel}: { id: ${padId}, label: ${padDispLabel}, type: '${e.type}' },`
  })

  return `/**
 * Exchange Directory — Comprehensive list of supported cryptocurrency exchanges.
 *
 * Source: CCXT library exchange adapters (https://github.com/ccxt/ccxt)
 *         CoinGecko exchanges list (https://api.coingecko.com/api/v3/exchanges/list)
 * Last generated: ${dateStr}
 * CCXT exchanges scanned: ${ccxtCount}
 * CoinGecko exchanges fetched: ${geckoCount}
 *
 * To regenerate this file, run:
 *   node scripts/generate-exchanges.mjs
 *
 * Spot-only exchanges are included. Futures-only variants are excluded
 * to keep the dropdown focused on arbitrage-relevant spot venues.
 */

export interface ExchangeEntry {
  /** CCXT exchange ID (lowercase, used for API connections) */
  id: string
  /** Human-readable display name */
  label: string
  /** Exchange type: centralised or decentralised */
  type: 'cex' | 'dex'
}

/**
 * Master dictionary keyed by display label.
 * The label is what the user sees in the dropdown; \`id\` is what CCXT uses.
 */
export const EXCHANGE_DIRECTORY: Record<string, ExchangeEntry> = {
${lines.join('\n')}
}

/**
 * Sorted list of exchange display names for use in dropdown selectors.
 */
export const EXCHANGE_NAMES: string[] = Object.keys(EXCHANGE_DIRECTORY).sort(
  (a, b) => a.localeCompare(b, undefined, { sensitivity: 'base' }),
)

/**
 * Look up the CCXT exchange ID for a given display name.
 * Falls back to lowercase of the input if not found in the directory.
 */
export function resolveExchangeId(displayName: string): string {
  const entry = EXCHANGE_DIRECTORY[displayName]

  if (entry) {
    return entry.id
  }

  // Try case-insensitive match
  const match = Object.values(EXCHANGE_DIRECTORY).find(
    (e) => e.label.toLowerCase() === displayName.toLowerCase() || e.id === displayName.toLowerCase(),
  )

  return match?.id ?? displayName.toLowerCase()
}
`
}

async function main() {
  console.log('Exchange directory generator')
  console.log('============================')

  const [geckoExchanges, ccxtExchanges] = await Promise.all([
    fetchCoinGeckoExchanges(),
    getCcxtExchanges(),
  ])

  // Build a geckoId → name lookup for cross-referencing
  const geckoLookup = new Map()

  for (const ex of geckoExchanges) {
    geckoLookup.set(ex.id, ex.name)
  }

  // Build final list combining CCXT and CoinGecko
  const entries = []
  const seenIds = new Set()
  const seenNames = new Set()

  const addEntry = (id, name, type) => {
    const normalizedName = name.trim()
    if (seenIds.has(id) || seenNames.has(normalizedName.toLowerCase())) {
      return
    }
    seenIds.add(id)
    seenNames.add(normalizedName.toLowerCase())
    entries.push({ id, label: normalizedName, type })
  }

  for (const ccxtEx of ccxtExchanges) {
    if (shouldExclude(ccxtEx.id)) continue
    addEntry(ccxtEx.id, ccxtEx.name, classifyExchange(ccxtEx.id, ccxtEx.name))
  }

  for (const geckoEx of geckoExchanges) {
    if (shouldExclude(geckoEx.id)) continue
    addEntry(geckoEx.id, geckoEx.name, classifyExchange(geckoEx.id, geckoEx.name))
  }

  // Sort alphabetically by label
  entries.sort((a, b) => a.label.localeCompare(b.label, undefined, { sensitivity: 'base' }))

  const output = generateTypeScript(entries, geckoExchanges.length, ccxtExchanges.length)

  writeFileSync(OUTPUT_PATH, output, 'utf-8')

  console.log(`\n  ✓ Wrote ${entries.length} exchanges to:`)
  console.log(`    ${OUTPUT_PATH}`)
}

main().catch((error) => {
  console.error('Failed:', error)
  process.exit(1)
})
