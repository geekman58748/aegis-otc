<div align="center">

<br/>

<img src="docs/assets/wallet.jpg" alt="Aegis OTC — Connect Wallet" width="100%"/>

<br/><br/>

# 🛡 Aegis OTC

### Private escrow trading on Solana. Amounts hidden on-chain. No middleman.

<br/>

[![Solana](https://img.shields.io/badge/Solana-Devnet-9945FF?style=flat-square&logo=solana)](https://solana.com)
[![Umbra](https://img.shields.io/badge/Umbra-Privacy%20Layer-00d4ff?style=flat-square)](https://www.umbra.cash)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.9-3178C6?style=flat-square&logo=typescript)](https://www.typescriptlang.org)
[![Vite](https://img.shields.io/badge/Vite-7-646CFF?style=flat-square&logo=vite)](https://vitejs.dev)
[![Supabase](https://img.shields.io/badge/Supabase-PostgreSQL-3ECF8E?style=flat-square&logo=supabase)](https://supabase.com)

</div>

---

## The Problem

OTC crypto deals are done in Telegram DMs, Discord, and Signal.  
Amounts are public on-chain. Counterparties ghost. Funds disappear.

**Aegis fixes this.**

Two parties. One encrypted escrow. One one-time code.  
Neither side can see what the other locked — until both commit.

---

## The Flow

```mermaid
flowchart LR
    A([🛡 Connect Wallet]) --> B([📋 Create Deal])
    B --> C([🔐 Lock Funds On-Chain])
    C --> D([📤 Share One-Time Code])
    D --> E([🤝 Counterparty Stakes])
    E --> F([✅ Settlement])

    style A fill:#1a1a2e,stroke:#4f9fff,color:#e2e2de
    style B fill:#1a1a2e,stroke:#4f9fff,color:#e2e2de
    style C fill:#1a1a2e,stroke:#2deba8,color:#e2e2de
    style D fill:#1a1a2e,stroke:#a78bfa,color:#e2e2de
    style E fill:#1a1a2e,stroke:#a78bfa,color:#e2e2de
    style F fill:#1a1a2e,stroke:#2deba8,color:#2deba8
```

---

## UI · Walk the App

### Step 1 — Connect Wallet

<img src="docs/assets/wallet.jpg" alt="Connect Wallet" width="100%"/>

> Pick your weapon. Phantom, Solflare, or Backpack. Non-custodial from the first click.  
> Demo mode available — no wallet installed? Still works.

---

### Step 2 — Dashboard

<img src="docs/assets/dashboard.jpg" alt="Dashboard" width="100%"/>

> Rep score, active deals, order book, vault status — all in one view.  
> Amounts are blurred by default. Hover to reveal. Your business stays yours.

---

### Step 3 — Create a Deal

<img src="docs/assets/create.jpg" alt="Create Deal" width="100%"/>

> Set terms, choose your window (5 min → 24 hr), stake your side.  
> All metadata encrypted before hitting Supabase. One real on-chain transaction.  
> Walk away with a one-time code — share it via Signal, DM, or smoke signal.

---

## Architecture

```
┌─────────────────────────────────────────────┐
│              Aegis OTC Frontend              │
│         Vanilla TS + Vite 7 + HTML          │
└─────────────┬───────────────┬───────────────┘
              │               │
     ┌────────▼──────┐  ┌────▼────────────┐
     │  Solana RPC   │  │    Supabase DB   │
     │  (Helius)     │  │  (Deal storage)  │
     │               │  │  Encrypted rows  │
     └────────┬──────┘  └─────────────────┘
              │
     ┌────────▼──────────────────────┐
     │        On-Chain Escrow        │
     │  SPL Token Transfer → Vault   │
     │  GxwE7kQ…gSRTXXiTMe          │
     └───────────────────────────────┘
```

**Key decisions:**

| Choice | Why |
|--------|-----|
| Vanilla TS, no React | Fast, zero bundle overhead, direct DOM |
| Supabase | Encrypted deal storage with row-level security |
| SPL Token transfer | One clean tx, no simulation failures |
| One-time code | Decoupled from wallet address — share anywhere |
| Blur-to-reveal | Amounts never accidentally visible on screen |

---

## Privacy Model

Deal amounts are **blurred in the UI** by default — hover to reveal.  
Deal metadata is **encrypted before writing to Supabase**.  
On-chain: a standard SPL token transfer to the vault. No amount visible without a viewing key.  
The one-time code is stored hashed — Aegis never sees it in plaintext.

```
Maker creates deal ──► SPL transfer to vault ──► Code generated (hashed in DB)
                                                          │
                                          Share via Signal / DM / SMS
                                                          │
Taker enters code ──────────────────────► Deal loads from Supabase
                   ──► Stakes their side ──► Settlement window starts
```

---

## Stack

```bash
# Frontend
Vanilla TypeScript 5.9 + Vite 7
Syne + DM Sans + DM Mono (Google Fonts)

# Solana
@solana/web3.js ^1.87.6
@solana/spl-token
Helius RPC (https://rpc.helius.xyz)

# Privacy layer
@umbra-privacy/sdk ^4.0.0 (integrated, non-blocking)

# Backend
Supabase PostgreSQL — encrypted deal rows

# Wallets
Phantom · Solflare · Backpack · Demo mode
```

---

## Run It

```bash
# Install
pnpm install

# Run frontend (reads PORT env var)
pnpm --filter @workspace/aegis-otc run dev

# Run API server
pnpm --filter @workspace/api-server run dev

# Typecheck everything
pnpm run typecheck
```

---

## Vault

All deals lock to:

```
GxwE7kQvsVMjJgowgK76w3THawhZcXRG93gSRTXXiTMe
```

Solana Devnet. No real funds at risk.

---

<div align="center">

**Built for the Solana hackathon.**  
Private. Trustless. No DMs required.

*🛡 Aegis OTC*

</div>
