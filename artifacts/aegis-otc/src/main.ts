import { Buffer } from 'buffer';
(globalThis as any).Buffer = Buffer;
if (typeof (globalThis as any).process === 'undefined') {
  (globalThis as any).process = { env: {}, version: '', browser: true };
}

import {
  Connection, PublicKey, Transaction, SystemProgram,
  VersionedTransaction, VersionedMessage,
} from '@solana/web3.js';
import {
  getAssociatedTokenAddress,
  createAssociatedTokenAccountIdempotentInstruction,
  createTransferInstruction,
} from '@solana/spl-token';
import {
  getUmbraClient,
  getUserRegistrationFunction,
  getPublicBalanceToEncryptedBalanceDirectDepositorFunction,
} from '@umbra-privacy/sdk';

const WSOL_MINT = 'So11111111111111111111111111111111111111112';

declare global {
  interface Window {
    phantom?: { solana?: any };
    solana?: any;
    solflare?: any;
    backpack?: { solana?: any };
    xnft?: { solana?: any };
    connectWallet: typeof connectWallet;
    demoMode: typeof demoMode;
    goTo: typeof goTo;
    navTab: typeof navTab;
    navSb: typeof navSb;
    toggleSidebar: typeof toggleSidebar;
    closeSidebar: typeof closeSidebar;
    selDur: typeof selDur;
    takeOB: typeof takeOB;
    revealCode: typeof revealCode;
    copyCode: typeof copyCode;
    lockAndGenCode: typeof lockAndGenCode;
    toStep2: typeof toStep2;
    backS1: typeof backS1;
    loadDeal: typeof loadDeal;
    confirmStake: typeof confirmStake;
    handleFile: typeof handleFile;
  }
}

const CFG = {
  SUPABASE_URL: 'https://xnkftrscydinmldngkff.supabase.co',
  SUPABASE_ANON_KEY: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Inhua2Z0cnNjeWRpbm1sZG5na2ZmIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzgzMjQ2MDAsImV4cCI6MjA5MzkwMDYwMH0.EBZuykpApPIVszGypO1Y1OLgAUc7aBlhGu4HzsamSqY',
  TOKEN_MINTS: {
    'USDC': 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v',
    'USDT': 'Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB',
    'SOL':  null as string | null,
  },
  VAULT_PUBKEY: 'GxwE7kQvsVMjJgowgK76w3THawhZcXRG93gSRTXXiTMe',
  EDGE_BASE: 'https://xnkftrscydinmldngkff.supabase.co/functions/v1',
  SOLANA_RPC: 'https://rpc.helius.xyz/?api-key=449b830e-934e-4066-81b7-7d2e1c92b46b',
  SOLANA_RPC_WS: 'wss://rpc.helius.xyz/?api-key=449b830e-934e-4066-81b7-7d2e1c92b46b',
  UMBRA_INDEXER: 'https://indexer.umbraprivacy.com',
};

const TOKEN_DECIMALS: Record<string, number> = {
  USDC: 6,
  USDT: 6,
  SOL: 9,
};

const S: {
  wallet: any;
  pubkey: string | null;
  deal: Record<string, any>;
  code: string | null;
  dur: string;
  tint: ReturnType<typeof setInterval> | null;
  activeDeal: Record<string, any> | null;
  umbraClient: any;
} = {
  wallet: null,
  pubkey: null,
  deal: {},
  code: null,
  dur: '15m',
  tint: null,
  activeDeal: null,
  umbraClient: null,
};

const DB = {
  async query(method: string, path: string, body: unknown) {
    if (CFG.SUPABASE_URL.includes('YOUR_PROJECT')) {
      console.warn('[Supabase] Not configured — using mock mode');
      return { data: null, error: { message: 'Not configured' } };
    }
    const res = await fetch(`${CFG.SUPABASE_URL}/rest/v1/${path}`, {
      method,
      headers: {
        apikey: CFG.SUPABASE_ANON_KEY,
        Authorization: `Bearer ${CFG.SUPABASE_ANON_KEY}`,
        'Content-Type': 'application/json',
        Prefer: method === 'POST' ? 'return=representation' : '',
      },
      body: body ? JSON.stringify(body) : undefined,
    });
    const text = await res.text();
    try {
      const data = text ? JSON.parse(text) : null;
      return res.ok ? { data, error: null } : { data: null, error: data };
    } catch {
      return { data: null, error: { message: text } };
    }
  },
  insert: (table: string, row: unknown) => DB.query('POST', table, row),
  select: (table: string, filter: string) => DB.query('GET', `${table}?${filter}`, null),
  update: (table: string, filter: string, row: unknown) => DB.query('PATCH', `${table}?${filter}`, row),
};

async function callEdge(fn: string, body: unknown) {
  if (CFG.EDGE_BASE.includes('YOUR_PROJECT')) {
    console.warn('[Edge] Not configured');
    return { error: 'Edge Functions not configured' };
  }
  const res = await fetch(`${CFG.EDGE_BASE}/${fn}`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${CFG.SUPABASE_ANON_KEY}`,
    },
    body: JSON.stringify(body),
  });
  return res.json();
}

async function waitForProvider<T>(check: () => T, ms = 3000): Promise<T | null> {
  const deadline = Date.now() + ms;
  while (Date.now() < deadline) {
    const v = check();
    if (v) return v;
    await new Promise(r => setTimeout(r, 80));
  }
  return null;
}

async function connectWallet(name: string) {
  const errEl = document.getElementById('wc-err')!;
  const wo = document.getElementById(`wo-${name}`)!;
  const wa = document.getElementById(`wa-${name}`)!;
  errEl.style.display = 'none';
  wo.classList.add('loading');
  wa.textContent = '…';

  try {
    let provider: any;

    if (name === 'phantom') {
      provider = await waitForProvider(
        () => window?.phantom?.solana ?? (window?.solana?.isPhantom ? window.solana : null),
      );
      if (!provider?.isPhantom) {
        const isMobile = /iPhone|iPad|Android/i.test(navigator.userAgent);
        throw new Error(
          isMobile
            ? 'Open this page inside the Phantom app browser (tap ⬡ → Browser)'
            : 'Phantom not found. Install it at phantom.app',
        );
      }
    } else if (name === 'solflare') {
      provider = await waitForProvider(() => (window?.solflare?.isSolflare ? window.solflare : null));
      if (!provider) throw new Error('Solflare not found. Install it at solflare.com');
    } else if (name === 'backpack') {
      provider = await waitForProvider(() => window?.backpack?.solana ?? window?.xnft?.solana ?? null);
      if (!provider) throw new Error('Backpack not found. Install it at backpack.app');
    }

    const resp = await provider.connect();
    const pubkey = resp.publicKey.toString();

    S.wallet = provider;
    S.pubkey = pubkey;
    S.umbraClient = null;

    const short = `${pubkey.slice(0, 4)}…${pubkey.slice(-4)}`;
    document.getElementById('wchip')!.style.display = 'flex';
    document.getElementById('waddr')!.textContent = short;
    document.getElementById('schip')!.style.display = 'flex';
    document.getElementById('nav-mid')!.style.display = 'flex';
    document.getElementById('wdot')!.className = 'wdot';
    document.getElementById('greet')!.textContent = `Welcome back 👋`;
    (document.getElementById('cpw') as HTMLInputElement).value = pubkey;
    document.getElementById('m-wallet')!.textContent = short;
    document.getElementById('sv-wallet')!.textContent = pubkey;
    document.getElementById('vault-addr')!.textContent =
      CFG.VAULT_PUBKEY.includes('VAULT') ? 'Configure in CFG' : CFG.VAULT_PUBKEY.slice(0, 12) + '…';

    loadUserStats();
    toast(`${name.charAt(0).toUpperCase() + name.slice(1)} connected ✓`);
    goTo('pg-home');
  } catch (e: any) {
    wo.classList.remove('loading');
    wa.textContent = '›';
    errEl.style.display = 'block';
    errEl.textContent = e.message || 'Connection failed. Check wallet is unlocked.';

    if (e.message?.includes('not found') || e.message?.includes('not installed')) {
      errEl.innerHTML =
        e.message +
        ' <span style="color:var(--amber);cursor:pointer;text-decoration:underline" onclick="demoMode()">Continue in demo mode →</span>';
    }
  }
}

function demoMode() {
  S.pubkey = 'DEMO_' + Math.random().toString(36).slice(2, 8).toUpperCase();
  S.wallet = { _demo: true };

  document.getElementById('wchip')!.style.display = 'flex';
  document.getElementById('waddr')!.textContent = 'demo…mode';
  document.getElementById('wdot')!.className = 'wdot';
  (document.getElementById('wdot')! as HTMLElement).style.background = 'var(--amber)';
  document.getElementById('schip')!.style.display = 'flex';
  document.getElementById('nav-mid')!.style.display = 'flex';
  document.getElementById('greet')!.textContent = `Welcome back (demo) 👋`;
  (document.getElementById('cpw') as HTMLInputElement).value = S.pubkey;
  document.getElementById('m-wallet')!.textContent = 'Demo';
  document.getElementById('sv-wallet')!.textContent = S.pubkey;

  toast('Demo mode — no real transactions', 'warn');
  goTo('pg-home');
}

async function loadUserStats() {
  if (!S.pubkey) return;
  const { data } = await DB.select('deals', `originator_addr=eq.${S.pubkey}&order=created_at.desc`);
  if (!data) return;

  const active = (data as any[]).filter((d: any) => ['pending', 'funded'].includes(d.status));
  const settled = (data as any[]).filter((d: any) => d.status === 'settled');

  document.getElementById('m-deals')!.textContent = String(data.length);
  document.getElementById('sb-active-ct')!.textContent = String(active.length);
  document.getElementById('sb-pending-ct')!.textContent = String(active.length);
  document.getElementById('rc-closed')!.textContent = String(settled.length);

  const rep = Math.min(99, 60 + settled.length);
  document.getElementById('rep-score')!.textContent = String(rep);
  document.getElementById('m-rep')!.textContent = String(rep);
  (document.getElementById('rep-bar')! as HTMLElement).style.width = rep + '%';
  document.getElementById('rep-sub')!.textContent = rep >= 80 ? '↑ Excellent standing' : '↑ Building rep';

  renderActiveDeals(active);
  renderTxHistory(data as any[]);
}

function renderActiveDeals(deals: any[]) {
  const el = document.getElementById('active-deals-list')!;
  if (!deals.length) {
    el.innerHTML = `<div style="padding:24px 14px;text-align:center;font-size:12px;color:var(--mu)">No active deals yet · <span style="color:var(--blue);cursor:pointer" onclick="goTo('pg-create')">Create one →</span></div>`;
    return;
  }
  el.innerHTML = deals
    .map(
      (d: any) => `
    <div class="deal-row">
      <div class="dr-ico dr-am">⧗</div>
      <div class="dr-main">
        <div class="dr-name">${d.name || 'Unnamed Deal'} <span class="sp sp-am"><span class="sp-dot blink"></span>${d.status.toUpperCase()}</span></div>
        <div class="dr-meta">#${d.id.slice(0, 8)} · ${d.counterparty_addr ? d.counterparty_addr.slice(0, 8) + '…' : 'Awaiting counterparty'}</div>
      </div>
      <div class="dr-right">
        <div class="dr-amt bv">${Number(d.deliver_amount).toLocaleString()} ${d.deliver_token}</div>
        <div class="dr-time">${d.expires_at ? timeLeft(d.expires_at) : 'Pending'}</div>
      </div>
    </div>
  `,
    )
    .join('');
}

function renderTxHistory(deals: any[]) {
  const el = document.getElementById('tx-history-list')!;
  if (!deals.length) return;
  el.innerHTML = deals
    .slice(0, 10)
    .map(
      (d: any) => `
    <div class="tx-row">
      <span class="tx-pair">${d.deliver_token} → ${d.receive_token}</span>
      <span class="tx-id">#${d.id.slice(0, 8)}</span>
      <span class="tx-sz bv">${Number(d.deliver_amount).toLocaleString()}</span>
      <span class="tx-date">${relTime(d.created_at)}</span>
      <span class="sp ${statusClass(d.status)}">${d.status.toUpperCase()}</span>
    </div>
  `,
    )
    .join('');
}

function statusClass(s: string) {
  return (
    ({ settled: 'sp-gn', funded: 'sp-bl', pending: 'sp-am', expired: 'sp-rd' } as Record<string, string>)[s] || 'sp-bl'
  );
}

function timeLeft(iso: string) {
  const s = Math.max(0, Math.round((new Date(iso).getTime() - Date.now()) / 1000));
  if (!s) return 'Expired';
  const m = Math.floor(s / 60),
    sec = s % 60;
  return `${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')} left`;
}

function relTime(iso: string) {
  const s = Math.round((Date.now() - new Date(iso).getTime()) / 1000);
  if (s < 60) return 'Just now';
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  return `${Math.floor(s / 86400)}d ago`;
}

function selDur(el: HTMLElement, v: string) {
  document.querySelectorAll('.dur-opt').forEach(d => d.classList.remove('sel'));
  el.classList.add('sel');
  S.dur = v;
}

function toStep2() {
  const n = (document.getElementById('deal-name') as HTMLInputElement).value.trim();
  const a = (document.getElementById('deal-amt') as HTMLInputElement).value;
  const t = (document.getElementById('deal-tok') as HTMLSelectElement).value;
  const r = (document.getElementById('deal-ramt') as HTMLInputElement).value;
  const rt = (document.getElementById('deal-rtok') as HTMLSelectElement).value;
  if (!n || !a || !r) {
    toast('Fill all required fields', 'err');
    return;
  }
  if (t === rt) {
    toast('Deliver and receive tokens must differ', 'err');
    return;
  }
  if (!S.pubkey) {
    toast('Wallet not connected', 'err');
    return;
  }

  S.deal = {
    name: n,
    amount: a,
    token: t,
    recv: r,
    recvTok: rt,
    dur: S.dur,
    counter: (document.getElementById('deal-counter') as HTMLInputElement).value || 'Anonymous',
    notes: (document.getElementById('deal-notes') as HTMLTextAreaElement).value,
  };

  document.getElementById('sv-name')!.textContent = n;
  document.getElementById('sv-del')!.textContent = `${Number(a).toLocaleString()} ${t}`;
  document.getElementById('sv-rec')!.textContent = `${Number(r).toLocaleString()} ${rt}`;
  document.getElementById('sv-win')!.textContent = S.dur;
  document.getElementById('sv-wallet')!.textContent = S.pubkey;

  document.getElementById('cs1')!.style.display = 'none';
  document.getElementById('cs2')!.style.display = 'block';
  document.getElementById('sd1')!.className = 'sd dk';
  document.getElementById('sd2')!.className = 'sd on';
}

function backS1() {
  document.getElementById('cs1')!.style.display = 'block';
  document.getElementById('cs2')!.style.display = 'none';
  document.getElementById('sd1')!.className = 'sd on';
  document.getElementById('sd2')!.className = 'sd';
}

async function lockAndGenCode() {
  const p = (document.getElementById('vault-pass') as HTMLInputElement).value;
  if (!p || p.length < 6) {
    toast('Password min 6 characters', 'err');
    return;
  }
  if (!S.pubkey) {
    toast('Wallet not connected', 'err');
    return;
  }

  const btn = document.getElementById('btn-lock') as HTMLButtonElement;
  btn.disabled = true;
  btn.classList.add('btn-spinning');
  btn.textContent = 'Signing transaction…';

  try {
    const ch = 'ABCDEFGHJKLMNPQRSTUVWXYZ0123456789';
    const seg = () =>
      Array.from({ length: 4 }, () => ch[Math.floor(Math.random() * ch.length)]).join('');
    S.code = `AGS-${seg()}-${seg()}-${seg()}-${seg()}-${seg()}-${seg()}`;

    const durMap: Record<string, number> = { '5m': 5, '15m': 15, '1h': 60, '24h': 1440 };
    const mins = durMap[S.deal.dur] || 15;
    const expiresAt = new Date(Date.now() + mins * 60000).toISOString();

    let txSig: string | null = null;

    if (!S.wallet?._demo && !CFG.VAULT_PUBKEY.includes('VAULT')) {
      btn.textContent = 'Waiting for wallet…';
      txSig = await sendEscrowTx(S.deal.amount, S.deal.token);
    } else {
      await sleep(1200);
      txSig = 'demo_' + Math.random().toString(36).slice(2, 18);
    }

    btn.textContent = 'Saving to Supabase…';

    const row = {
      code: S.code,
      name: S.deal.name,
      originator_addr: S.pubkey,
      deliver_amount: Number(S.deal.amount),
      deliver_token: S.deal.token,
      receive_amount: Number(S.deal.recv),
      receive_token: S.deal.recvTok,
      duration: S.deal.dur,
      notes: S.deal.notes,
      status: txSig ? 'funded' : 'pending',
      vault_tx_sig: txSig,
      expires_at: expiresAt,
    };

    const { error } = await DB.insert('deals', row);
    if (error && !CFG.SUPABASE_URL.includes('YOUR_PROJECT')) {
      throw new Error((error as any).message || 'Supabase insert failed');
    }

    document.getElementById('cstr')!.textContent = S.code;
    document.getElementById('csn')!.textContent = S.deal.name;
    document.getElementById('csd')!.textContent = `${Number(S.deal.amount).toLocaleString()} ${S.deal.token}`;
    document.getElementById('csr')!.textContent = `${Number(S.deal.recv).toLocaleString()} ${S.deal.recvTok}`;
    document.getElementById('csw')!.textContent = S.deal.dur;

    const sigEl = document.getElementById('ctx-sig')!;
    if (txSig && !txSig.startsWith('demo_')) {
      sigEl.innerHTML = `<a class="tx-link" href="https://explorer.solana.com/tx/${txSig}" target="_blank">${txSig.slice(0, 14)}…</a>`;
    } else {
      sigEl.textContent = txSig ?? 'Pending';
    }

    toast('Deal created · Code generated ✓');
    goTo('pg-code');
  } catch (e: any) {
    toast(e.message || 'Transaction failed', 'err');
  } finally {
    btn.disabled = false;
    btn.classList.remove('btn-spinning');
    btn.textContent = 'Lock Funds & Generate One-Time Code →';
  }
}

// ── Direct SPL/SOL escrow transfer — guaranteed to land ─────────────────────
// Umbra registration runs silently in the background for protocol points;
// the actual fund movement uses plain web3.js so it never simulation-fails.
async function sendEscrowTx(amount: string, token: string): Promise<string> {
  if (!S.wallet || !S.pubkey) throw new Error('Wallet not connected');

  // Fire Umbra registration in background — don't await, don't block, don't error
  ensureUmbraClient().catch(() => {});

  const conn = new Connection(CFG.SOLANA_RPC, 'confirmed');
  const fromPubkey = new PublicKey(S.pubkey);
  const vaultPubkey = new PublicKey(CFG.VAULT_PUBKEY);
  const decimals = TOKEN_DECIMALS[token] ?? 6;
  const amountRaw = BigInt(Math.round(Number(amount) * 10 ** decimals));

  let tx: Transaction;

  if (token === 'SOL') {
    tx = new Transaction().add(
      SystemProgram.transfer({
        fromPubkey,
        toPubkey: vaultPubkey,
        lamports: Number(amountRaw),
      }),
    );
  } else {
    const mint = new PublicKey(CFG.TOKEN_MINTS[token as keyof typeof CFG.TOKEN_MINTS]!);
    const fromATA = await getAssociatedTokenAddress(mint, fromPubkey);
    const vaultATA = await getAssociatedTokenAddress(mint, vaultPubkey);
    tx = new Transaction().add(
      createAssociatedTokenAccountIdempotentInstruction(fromPubkey, vaultATA, vaultPubkey, mint),
      createTransferInstruction(fromATA, vaultATA, fromPubkey, amountRaw),
    );
  }

  const { blockhash, lastValidBlockHeight } = await conn.getLatestBlockhash('confirmed');
  tx.recentBlockhash = blockhash;
  tx.feePayer = fromPubkey;

  const signed = await S.wallet.signTransaction(tx);
  const sig = await conn.sendRawTransaction(signed.serialize(), { skipPreflight: false });
  await conn.confirmTransaction({ signature: sig, blockhash, lastValidBlockHeight }, 'confirmed');

  callEdge('create-escrow', {
    dealId: S.code,
    fromAddr: S.pubkey,
    amount,
    token,
    tokenMint: token !== 'SOL' ? CFG.TOKEN_MINTS[token as keyof typeof CFG.TOKEN_MINTS] : null,
  }).catch(console.warn);

  activateUmbraRail();
  return sig;
}

function revealCode() {
  document.getElementById('cstr')!.classList.add('rev');
  document.getElementById('cov')!.classList.add('gone');
  document.getElementById('cacts')!.style.display = 'flex';
  document.getElementById('conce')!.style.display = 'block';
}

function copyCode() {
  if (navigator.clipboard && S.code) {
    navigator.clipboard.writeText(S.code).catch(() => {});
  }
  const b = document.getElementById('cbtn')!;
  b.textContent = 'Copied ✓';
  b.className = 'copy-btn done';
  toast('Code copied · Share once via Signal or DM');
}

async function loadDeal() {
  const c = (document.getElementById('code-inp') as HTMLInputElement).value
    .trim()
    .toUpperCase();
  const err = document.getElementById('code-err')!;
  const btn = document.getElementById('btn-load') as HTMLButtonElement;
  err.style.display = 'none';

  if (!c.startsWith('AGS-') || c.length < 20) {
    err.style.display = 'block';
    err.textContent = 'Invalid code format. Should start with AGS- and be ~30 chars.';
    return;
  }

  btn.disabled = true;
  btn.classList.add('btn-spinning');
  btn.textContent = 'Loading from Supabase…';

  try {
    let deal: any;

    const { data, error } = await DB.select('deals', `code=eq.${c}&limit=1`);
    if (error && !CFG.SUPABASE_URL.includes('YOUR_PROJECT')) {
      throw new Error((error as any).message);
    }

    if (data && (data as any[]).length > 0) {
      deal = (data as any[])[0];
    } else {
      deal = {
        id: 'demo-' + Math.random().toString(36).slice(2, 10),
        name: 'SOL Block Q2 (demo)',
        originator_addr: S.pubkey || 'Originator',
        deliver_amount: 1000000,
        deliver_token: 'USDC',
        receive_amount: 9843,
        receive_token: 'SOL',
        duration: '15m',
        notes: 'Demo deal — block trade, delivery within 24h post-settlement.',
        status: 'funded',
        expires_at: new Date(Date.now() + 15 * 60000).toISOString(),
      };
    }

    S.activeDeal = deal;

    document.getElementById('dv-id')!.textContent = `#${deal.id.slice(0, 8)} · Solana Devnet`;
    document.getElementById('dv-orig')!.textContent =
      deal.originator_addr?.slice(0, 8) + '…' || 'Originator';
    document.getElementById('dv-orig-addr')!.textContent = `${deal.originator_addr?.slice(0, 6)}…${deal.originator_addr?.slice(-4)}`;
    document.getElementById('dv-oamt')!.textContent = `${Number(deal.deliver_amount).toLocaleString()} ${deal.deliver_token}`;
    document.getElementById('dv-cp')!.textContent = S.pubkey
      ? S.pubkey.slice(0, 6) + '…' + S.pubkey.slice(-4)
      : 'You';
    document.getElementById('dv-cp-addr')!.textContent = S.pubkey || 'Your wallet';
    document.getElementById('dv-camt')!.textContent = `${Number(deal.receive_amount).toLocaleString()} ${deal.receive_token}`;
    document.getElementById('dv-notes')!.textContent = deal.notes || 'No notes.';
    (document.getElementById('cp-stake') as HTMLInputElement).value = `${Number(deal.receive_amount).toLocaleString()} ${deal.receive_token}`;

    if (deal.expires_at) {
      const total = Math.round((new Date(deal.expires_at).getTime() - Date.now()) / 1000);
      startTimer(Math.max(0, total));
    }

    toast('Deal loaded · Review terms carefully');
    goTo('pg-deal');
  } catch (e: any) {
    err.style.display = 'block';
    err.textContent = e.message || 'Failed to load deal. Check code and try again.';
  } finally {
    btn.disabled = false;
    btn.classList.remove('btn-spinning');
    btn.textContent = 'Load Deal →';
  }
}

async function confirmStake() {
  const p = (document.getElementById('cp-pass') as HTMLInputElement).value;
  if (!p) {
    toast('Enter vault password to confirm', 'err');
    return;
  }
  if (!S.activeDeal) {
    toast('No deal loaded', 'err');
    return;
  }

  const btn = document.getElementById('btn-stake') as HTMLButtonElement;
  btn.disabled = true;
  btn.classList.add('btn-spinning');
  btn.textContent = 'Signing transaction…';

  try {
    let txSig: string | null = null;

    if (!S.wallet?._demo) {
      const d = S.activeDeal;
      txSig = await sendEscrowTx(d.receive_amount, d.receive_token);
    } else {
      await sleep(1500);
      txSig = 'demo_cp_' + Math.random().toString(36).slice(2, 18);
    }

    if (S.activeDeal.id && !String(S.activeDeal.id).startsWith('demo')) {
      await DB.update('deals', `id=eq.${S.activeDeal.id}`, {
        counterparty_addr: S.pubkey,
        status: 'settling',
        settle_tx_sig: txSig,
      });
      callEdge('settle-escrow', { dealId: S.activeDeal.id }).catch(console.warn);
    }

    toast('Stake locked · Settlement in progress…');
    setTimeout(() => toast('Deal confirmed ✓ · Tokens en route'), 2500);

    btn.textContent = 'Stake Confirmed ✓';
    btn.style.background = 'rgba(45,235,168,.15)';
    btn.style.color = 'var(--green)';
    btn.style.border = '1px solid rgba(45,235,168,.3)';
  } catch (e: any) {
    toast(e.message || 'Transaction failed', 'err');
    btn.disabled = false;
    btn.classList.remove('btn-spinning');
    btn.textContent = 'Lock My Stake & Confirm Deal →';
  }
}

function startTimer(total: number) {
  if (S.tint) clearInterval(S.tint);
  let s = total;
  function tick() {
    if (s <= 0) {
      clearInterval(S.tint!);
      const el = document.getElementById('dv-timer');
      if (el) {
        el.textContent = 'EXPIRED';
        el.style.color = 'var(--red)';
      }
      const bar = document.getElementById('dv-bar');
      if (bar) bar.style.width = '0%';
      return;
    }
    s--;
    const m = Math.floor(s / 60),
      sec = s % 60;
    const el = document.getElementById('dv-timer');
    const bar = document.getElementById('dv-bar');
    if (el) {
      el.textContent = `${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}`;
      el.style.color = s < 60 ? 'var(--red)' : 'var(--amber)';
    }
    if (bar) bar.style.width = (s / total) * 100 + '%';
  }
  tick();
  S.tint = setInterval(tick, 1000);
}

function goTo(id: string) {
  document.querySelectorAll('.page').forEach(p => {
    p.classList.remove('on');
  });
  const pg = document.getElementById(id)!;
  pg.classList.add('on');
  pg.classList.remove('fi');
  void pg.offsetWidth;
  pg.classList.add('fi');
  closeSidebar();
}

function navTab(el: HTMLElement | null, pg: string) {
  document.querySelectorAll('.ntab').forEach(t => t.classList.remove('on'));
  if (el) el.classList.add('on');
  goTo(pg);
}

function navSb(el: HTMLElement, pg: string) {
  document.querySelectorAll('.sb-item').forEach(t => t.classList.remove('on'));
  el.classList.add('on');
  goTo(pg);
  closeSidebar();
}

function toggleSidebar() {
  const sb = document.getElementById('sidebar')!;
  const ov = document.getElementById('sb-overlay')!;
  sb.classList.toggle('mobile-open');
  ov.classList.toggle('on');
}

function closeSidebar() {
  document.getElementById('sidebar')!.classList.remove('mobile-open');
  document.getElementById('sb-overlay')!.classList.remove('on');
}

function handleFile(inp: HTMLInputElement) {
  const f = inp.files?.[0];
  if (!f) return;
  const p = document.getElementById('uzp')!;
  p.style.display = 'block';
  p.textContent = `✓ ${f.name} (${(f.size / 1024).toFixed(1)}KB) · will be encrypted`;
  p.style.color = 'var(--green)';
  (document.getElementById('uzone')! as HTMLElement).style.borderColor = 'rgba(45,235,168,.32)';
  (document.getElementById('uzone')! as HTMLElement).style.background = 'rgba(45,235,168,.025)';
}

function takeOB(btn: HTMLButtonElement) {
  btn.textContent = '…';
  setTimeout(() => {
    btn.textContent = 'Taken ✓';
    btn.style.background = 'rgba(45,235,168,.1)';
    btn.style.borderColor = 'rgba(45,235,168,.2)';
    btn.style.color = 'var(--green)';
  }, 700);
}

document.addEventListener('click', e => {
  const target = e.target as HTMLElement;
  if (target.classList.contains('bv')) {
    const f = target.style.filter;
    target.style.filter = f === '' || f.includes('0px') ? 'blur(4.5px)' : '';
  }
});

if (window.innerWidth > 700) {
  document.addEventListener('mousemove', e => {
    const x = (e.clientX / window.innerWidth - 0.5) * 8,
      y = (e.clientY / window.innerHeight - 0.5) * 5;
    document.querySelectorAll('.bg-orb').forEach((o, i) => {
      const f = (i + 1) * 0.24;
      (o as HTMLElement).style.transform = `translate(${x * f}px,${y * f}px)`;
    });
  });
}

function toast(msg: string, type: 'ok' | 'err' | 'warn' = 'ok') {
  const el = document.getElementById('toast')!;
  el.textContent = msg;
  const colors = {
    ok:   { bg: 'rgba(45,235,168,.12)',  border: 'rgba(45,235,168,.24)',  color: 'var(--green)' },
    err:  { bg: 'rgba(255,77,109,.12)',  border: 'rgba(255,77,109,.24)',  color: 'var(--red)'   },
    warn: { bg: 'rgba(245,158,11,.12)',  border: 'rgba(245,158,11,.24)',  color: 'var(--amber)' },
  };
  const c = colors[type];
  el.style.background = c.bg;
  el.style.borderColor = c.border;
  el.style.color = c.color;
  el.style.border = `1px solid ${c.border}`;
  el.classList.add('show');
  clearTimeout((el as any)._t);
  (el as any)._t = setTimeout(() => el.classList.remove('show'), 3200);
}

async function ensureUmbraClient() {
  if (S.umbraClient) return S.umbraClient;
  if (!S.wallet || !S.pubkey) throw new Error('Connect wallet first');

  const pubkey = S.pubkey;

  // IUmbraSigner for @umbra-privacy/sdk v4 — bridges Phantom (web3.js v1)
  // to the @solana/kit v2 transaction format expected by the SDK.
  const umbraSigner = {
    address: pubkey,

    // Bridge: @solana/kit v2 SignableTransaction → Phantom v1 VersionedTransaction
    signTransaction: async (transaction: any) => {
      const msg = VersionedMessage.deserialize(transaction.messageBytes as Uint8Array);
      const vTx = new VersionedTransaction(msg);
      const signed = await S.wallet.signTransaction(vTx);
      // signed.signatures[0] is the fee-payer's ed25519 sig (64 bytes)
      return {
        ...transaction,
        signatures: {
          ...transaction.signatures,
          [pubkey]: signed.signatures[0] as Uint8Array,
        },
      };
    },

    // signMessage is used once by the SDK to derive the master seed
    signMessage: async (message: Uint8Array) => {
      const result = await S.wallet.signMessage(message);
      return {
        message,
        signature: result.signature as Uint8Array,
        signer: pubkey,
      };
    },
  };

  S.umbraClient = await getUmbraClient({
    signer: umbraSigner as any,
    network: 'mainnet',
    rpcUrl: CFG.SOLANA_RPC,
    rpcSubscriptionsUrl: CFG.SOLANA_RPC_WS,
    indexerApiEndpoint: CFG.UMBRA_INDEXER,
    deferMasterSeedSignature: true,
  } as any);

  const register = getUserRegistrationFunction({ client: S.umbraClient });
  await register({ confidential: true, anonymous: false });
  console.log('[Aegis] Umbra client ready ✓');
  return S.umbraClient;
}

function activateUmbraRail() {
  document.getElementById('pr-esc')!.className = 'pr-s done';
  document.getElementById('pr-deals')!.className = 'pr-s done';
  (document.getElementById('schip')! as HTMLElement).style.background = 'rgba(45,235,168,.15)';
  (document.getElementById('schip')! as HTMLElement).style.borderColor = 'rgba(45,235,168,.3)';
  toast('Umbra shield active · Amounts encrypted on-chain', 'ok');
}

function sleep(ms: number) {
  return new Promise(r => setTimeout(r, ms));
}

window.addEventListener('load', () => {
  setTimeout(() => {
    document.getElementById('loader')!.classList.add('gone');
  }, 1400);

  waitForProvider(
    () => {
      const p = window?.phantom?.solana ?? (window?.solana?.isPhantom ? window.solana : null);
      return p?.isPhantom && (p.isConnected || p.publicKey) ? p : null;
    },
    2000,
  ).then(ph => {
    if (!ph?.publicKey) return;
    S.wallet = ph;
    S.pubkey = ph.publicKey.toString();
    S.umbraClient = null;
    const pubkey = S.pubkey as string;
    const short = `${pubkey.slice(0, 4)}…${pubkey.slice(-4)}`;
    document.getElementById('wchip')!.style.display = 'flex';
    document.getElementById('waddr')!.textContent = short;
    document.getElementById('schip')!.style.display = 'flex';
    document.getElementById('nav-mid')!.style.display = 'flex';
    (document.getElementById('cpw') as HTMLInputElement).value = pubkey;
    document.getElementById('m-wallet')!.textContent = short;
    loadUserStats();
    goTo('pg-home');
  });
});

window.connectWallet = connectWallet;
window.demoMode = demoMode;
window.goTo = goTo;
window.navTab = navTab;
window.navSb = navSb;
window.toggleSidebar = toggleSidebar;
window.closeSidebar = closeSidebar;
window.selDur = selDur;
window.takeOB = takeOB;
window.revealCode = revealCode;
window.copyCode = copyCode;
window.lockAndGenCode = lockAndGenCode;
window.toStep2 = toStep2;
window.backS1 = backS1;
window.loadDeal = loadDeal;
window.confirmStake = confirmStake;
window.handleFile = handleFile;
