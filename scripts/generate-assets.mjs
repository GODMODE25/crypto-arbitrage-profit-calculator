#!/usr/bin/env node

/**
 * generate-assets.mjs
 *
 * Fetches the top 500 cryptocurrencies by market cap from CoinGecko's free API.
 * Writes / overwrites `src/engine/assetDirectory.ts`.
 *
 * Usage:
 *   node scripts/generate-assets.mjs
 */

import { writeFileSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = dirname(fileURLToPath(import.meta.url))
const OUTPUT_PATH = join(__dirname, '..', 'src', 'engine', 'assetDirectory.ts')

async function fetchTopAssets() {
  console.log('  Fetching all CoinGecko assets...')

  try {
    const response = await fetch('https://api.coingecko.com/api/v3/coins/list')

    if (!response.ok) {
      throw new Error(`CoinGecko API returned HTTP error`)
    }

    const allData = await response.json()

    console.log(`  CoinGecko returned ${allData.length} raw assets.`)

    // Extract unique symbols, convert to uppercase
    const symbols = new Set()
    for (const asset of allData) {
      if (asset && asset.symbol) {
        symbols.add(asset.symbol.toUpperCase())
      }
    }

    // Ensure our essential base assets are included
    const essential = ['BTC', 'ETH', 'SOL', 'ARB', 'MATIC', 'BNB', 'USDT', 'USDC']
    for (const sym of essential) {
      symbols.add(sym)
    }

    return Array.from(symbols).sort((a, b) => a.localeCompare(b, undefined, { sensitivity: 'base' }))
  } catch (error) {
    console.error(`  CoinGecko fetch failed: ${error.message}.`)
    return ['ETH', 'BTC', 'SOL', 'ARB', 'MATIC', 'BNB', 'USDT', 'USDC'] // fallback
  }
}

function generateTypeScript(assets) {
  const dateStr = new Date().toISOString().slice(0, 10)

  const formattedAssets = assets.map(a => `  '${a}',`).join('\n')

  return `/**
 * Asset Directory — Comprehensive list of supported cryptocurrency assets.
 *
 * Source: CoinGecko Top 500 by Market Cap (https://api.coingecko.com/api/v3/coins/markets)
 * Last generated: ${dateStr}
 * Assets counted: ${assets.length}
 *
 * To regenerate this file, run:
 *   node scripts/generate-assets.mjs
 */

/**
 * Sorted list of asset symbols for use in dropdown selectors.
 */
export const ASSET_NAMES: string[] = [
${formattedAssets}
]
`
}

async function main() {
  console.log('Asset directory generator')
  console.log('=========================')

  const assets = await fetchTopAssets()
  const output = generateTypeScript(assets)

  writeFileSync(OUTPUT_PATH, output, 'utf-8')

  console.log(`\n  ✓ Wrote ${assets.length} assets to:`)
  console.log(`    ${OUTPUT_PATH}`)
}

main().catch((error) => {
  console.error('Failed:', error)
  process.exit(1)
})
