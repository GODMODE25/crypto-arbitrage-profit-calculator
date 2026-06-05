# Crypto Arbitrage Profit Calculator

A full-stack, real-time cryptocurrency arbitrage calculator designed to analyze profit margins across centralized (CEX) and decentralized (DEX) exchanges. It factors in live trading prices, exchange fees, withdrawal/deposit fees, network gas, trade slippage, bridging costs, and execution risk.

## Features

- **Live Market Data:** Fetches real-time bid/ask prices directly from exchanges using the CCXT library.
- **Comprehensive Exchange Dictionary:** Supports over 1,400+ exchanges pulled directly from CoinGecko and CCXT.
- **Comprehensive Asset Support:** Supports over 13,000+ crypto assets pulled from CoinGecko.
- **Advanced Profit Engine:** Calculates Gross, Net, and Effective Profit while accounting for complex multi-leg fee stacks.
- **Bridge Module:** Calculates latency and cost implications for moving assets between chains (Ethereum, Arbitrum, Optimism, Solana, etc.).
- **Dynamic Viability Scoring:** Automatically grades the arbitrage route as 'Excellent', 'Good', 'Marginal', or 'Avoid' based on profit margin and execution risk.

## Architecture

The project consists of two parts:
1. **Frontend (Vite + React + TypeScript):** The sleek, dark-themed UI that manages the state of the trade, fees, and bridging.
2. **Backend (Node.js + Express):** A lightweight proxy server (`api/index.js`) that utilizes the `ccxt` library to fetch live market data and bypass CORS restrictions. It is fully compatible with Vercel Serverless Functions.

## Quick Start

### 1. Start the Backend Server
The backend server is required to fetch live prices from the exchanges.
\`\`\`bash
npm run api
\`\`\`
*The server will start on http://127.0.0.1:8787*

### 2. Start the Frontend
In a new terminal window, start the React frontend:
\`\`\`bash
npm install
npm run dev
\`\`\`
*The UI will be available at http://localhost:5173*

## Regenerating Data Dictionaries

The app uses generated dictionaries for its dropdowns to keep the UI fast. If you need to update the list of supported exchanges or assets to the latest available on CoinGecko, run the included generation scripts:

\`\`\`bash
node scripts/generate-exchanges.mjs
node scripts/generate-assets.mjs
\`\`\`

## Tech Stack
- **React 18**
- **Vite**
- **TypeScript**
- **Lucide React** (Icons)
- **CCXT** (Crypto Exchange API library)

## License
MIT
