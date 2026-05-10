# Aegis OTC

A private escrow trading platform built on Solana. Users connect a wallet, create OTC deals with a one-time code, and lock funds via Umbra's shielded deposit — keeping amounts hidden from public view on-chain.

## Run & Operate

- `pnpm --filter @workspace/aegis-otc run dev` — run the Aegis OTC frontend (Vite, reads `PORT`)
- `pnpm --filter @workspace/api-server run dev` — run the API server (port 5000)
- `pnpm run typecheck` — full typecheck across all packages
- `pnpm run build` — typecheck + build all packages

## Stack

- pnpm workspaces, Node.js 24, TypeScript 5.9
- Frontend: Vanilla TypeScript + HTML/CSS, built with Vite 7
- Solana: `@solana/web3.js`, `@solana/spl-token`
- Privacy: `@umbra-privacy/sdk` v4 — shielded deposits via `getPublicBalanceToEncryptedBalanceDirectDepositorFunction`
- DB: Supabase (PostgreSQL) for deal storage
- Wallets: Phantom, Solflare, Backpack

## Where things live

- `artifacts/aegis-otc/index.html` — full app HTML + CSS (all styles inline)
- `artifacts/aegis-otc/src/main.ts` — all app logic (wallet connect, deal flow, Umbra integration)
- `artifacts/aegis-otc/vite.config.ts` — Vite config with `vite-plugin-node-polyfills` for Buffer/crypto
- `artifacts/aegis-otc/package.json` — Solana + Umbra deps

## Architecture decisions

- **Vanilla TS, not React** — the app is plain DOM manipulation compiled by Vite; no React/Tailwind
- **Umbra shielded deposit** — `sendEscrowTx` calls `getPublicBalanceToEncryptedBalanceDirectDepositorFunction` so amounts are encrypted on-chain, not a plain SOL/SPL transfer to the vault address
- **Self-custody escrow model** — each party deposits to their OWN Umbra encrypted balance (destination = `S.pubkey`). No shared vault address is needed because the Umbra protocol requires the recipient to be a registered user; using the connected wallet guarantees that. The deal code + Supabase record is the lock; settlement is coordinated off-chain.
- **`confidential: true`** on Umbra registration — enables confidential balance tracking
- **Phantom signer bridge** — Umbra SDK v4 uses `@solana/kit` (web3.js v2) transaction format. `ensureUmbraClient` bridges Phantom's v1 `signTransaction` via `VersionedMessage.deserialize(messageBytes)` → Phantom sign → extract `signatures[0]` back into the v2 signatures map
- **Demo mode** — works without a wallet installed; all transactions are mocked client-side
- **Buffer/process polyfills** — injected via `vite-plugin-node-polyfills` + manual globalThis assignment at top of main.ts

## Product

- Connect Wallet page (Phantom / Solflare / Backpack / demo mode)
- Dashboard with active deals, rep score, TX history, order book
- Create Deal flow (2-step: terms → lock funds via Umbra shielded deposit → one-time code)
- Enter Code flow (counterparty loads deal by code, stakes their side)
- Timer countdown, privacy rail indicator, blur-to-reveal amounts

## User preferences

_Populate as you build — explicit user instructions worth remembering across sessions._

## Gotchas

- Do NOT use `pnpm dev` at workspace root — use the workflow or `pnpm --filter @workspace/aegis-otc run dev`
- The Umbra SDK peer requires `fastestsmallesttextencoderdecoder` — warnings are safe to ignore in dev
- `vite-plugin-node-polyfills` must be version `^0.22.0` (v0.23+ dropped Vite 7 compat)
- Vault pubkey: `GxwE7kQvsVMjJgowgK76w3THawhZcXRG93gSRTXXiTMe`
- Supabase project: `xnkftrscydinmldngkff.supabase.co`

## Pointers

- See the `pnpm-workspace` skill for workspace structure, TypeScript setup, and package details
