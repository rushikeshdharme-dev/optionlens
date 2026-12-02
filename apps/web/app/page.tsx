'use client';

import { FormEvent, useEffect, useMemo, useState } from 'react';

type View = 'dashboard' | 'upload' | 'chains' | 'builder' | 'results';
type Contract = {
  strike: number;
  type: 'CE' | 'PE';
  ltp: number;
  bid: number;
  ask: number;
  oi: number;
};
type Snapshot = {
  _id?: string;
  id?: string;
  symbol: string;
  expiry: string;
  snapshotTime: string;
  spotPrice: number;
  lotSize: number;
  contracts: Contract[];
};
type Strategy = {
  id: string;
  name: string;
  preset?: string | null;
  snapshotId: string;
  legs?: unknown[];
  createdAt?: string;
};
type LegDraft = { side: 'BUY' | 'SELL'; type: 'CE' | 'PE'; strike: number; lots: number };
type Analysis = {
  strategy: { id: string; name: string; preset?: string | null };
  snapshot: { symbol: string; expiry: string; spotPrice: number; lotSize: number };
  legs: Array<
    LegDraft & {
      entryPrice: number;
      marketPrice: number;
      iv: { success: boolean; impliedVolatility: number | null; reason?: string };
      greeks: Greeks | null;
    }
  >;
  netGreeks: Greeks;
  breakevens: number[];
  maximumProfit: number | 'unlimited';
  maximumLoss: number | 'unlimited';
  expiryPayoff: Point[];
  todayTheoreticalPnl: Point[];
};
type Greeks = { delta: number; gamma: number; theta: number; vega: number };
type Point = { underlyingPrice: number; pnl: number };

const nav: Array<[View, string]> = [
  ['dashboard', 'Overview'],
  ['upload', 'Upload CSV'],
  ['chains', 'Option chains'],
  ['builder', 'Strategy builder'],
];

async function request<T>(path: string, token: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`/backend${path}`, {
    ...init,
    headers: {
      ...(init?.body instanceof FormData ? {} : { 'Content-Type': 'application/json' }),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...init?.headers,
    },
  });
  if (!response.ok) {
    const error = (await response.json().catch(() => null)) as {
      message?: string | string[];
    } | null;
    throw new Error(
      Array.isArray(error?.message)
        ? error!.message.join(', ')
        : (error?.message ?? 'Request failed.'),
    );
  }
  return response.json() as Promise<T>;
}

export default function HomePage() {
  const [token, setToken] = useState('');
  const [view, setView] = useState<View>('dashboard');
  const [strategies, setStrategies] = useState<Strategy[]>([]);
  const [snapshots, setSnapshots] = useState<Snapshot[]>([]);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [analysis, setAnalysis] = useState<Analysis | null>(null);

  const loadDashboard = async (activeToken = token) => {
    if (!activeToken) return;
    setLoading(true);
    setError('');
    try {
      const [savedStrategies, uploadedSnapshots] = await Promise.all([
        request<Strategy[]>('/strategies', activeToken),
        request<Snapshot[]>('/option-chains/snapshots', activeToken),
      ]);
      setStrategies(savedStrategies);
      setSnapshots(uploadedSnapshots);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not load your workspace.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    const saved = window.localStorage.getItem('optionlens-token');
    if (saved) {
      setToken(saved);
      void loadDashboard(saved);
    }
  }, []);
  const logout = () => {
    window.localStorage.removeItem('optionlens-token');
    setToken('');
    setStrategies([]);
    setSnapshots([]);
    setView('dashboard');
  };
  const selectView = (next: View) => {
    setError('');
    setView(next);
    if (next === 'dashboard') void loadDashboard();
  };

  if (!token)
    return (
      <AuthScreen
        onAuthenticated={(value) => {
          window.localStorage.setItem('optionlens-token', value);
          setToken(value);
          void loadDashboard(value);
        }}
      />
    );

  return (
    <main className="min-h-screen lg:flex">
      <aside className="border-b border-slate-200 bg-slate-950 px-5 py-5 text-white lg:min-h-screen lg:w-64 lg:border-b-0 lg:border-r">
        <div className="mb-8 flex items-center gap-3">
          <div className="grid h-9 w-9 place-items-center rounded-xl bg-cyan-400 font-black text-slate-950">
            O
          </div>
          <div>
            <p className="font-semibold">OptionLens</p>
            <p className="text-xs text-slate-400">Strategy workspace</p>
          </div>
        </div>
        <nav className="flex gap-2 overflow-x-auto lg:flex-col">
          {nav.map(([key, label]) => (
            <button
              key={key}
              onClick={() => selectView(key)}
              className={`whitespace-nowrap rounded-lg px-3 py-2 text-left text-sm ${view === key ? 'bg-slate-800 text-white' : 'text-slate-300 hover:bg-slate-900'}`}
            >
              {label}
            </button>
          ))}
        </nav>
        <button onClick={logout} className="mt-8 text-sm text-slate-400 hover:text-white">
          Sign out
        </button>
      </aside>
      <section className="min-w-0 flex-1 p-5 md:p-8">
        <header className="mb-7 flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-sm font-medium text-cyan-700">Options analytics</p>
            <h1 className="text-2xl font-bold tracking-tight">
              {view === 'results' ? 'Strategy results' : nav.find(([key]) => key === view)?.[1]}
            </h1>
          </div>
          <button
            onClick={() => void loadDashboard()}
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium hover:bg-slate-50"
          >
            Refresh
          </button>
        </header>
        {error && (
          <div className="mb-5 rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800">
            {error}
          </div>
        )}
        {loading && (
          <div className="mb-5 animate-pulse rounded-xl bg-slate-200 p-4 text-sm text-slate-500">
            Loading your data…
          </div>
        )}
        {view === 'dashboard' && (
          <Dashboard
            strategies={strategies}
            snapshots={snapshots}
            onBuild={() => selectView('builder')}
            onAnalyse={async (id) => {
              try {
                setLoading(true);
                const value = await request<Analysis>(`/strategies/${id}/analysis`, token);
                setAnalysis(value);
                setView('results');
              } catch (caught) {
                setError(caught instanceof Error ? caught.message : 'Could not analyse strategy.');
              } finally {
                setLoading(false);
              }
            }}
          />
        )}
        {view === 'upload' && (
          <UploadForm
            token={token}
            onDone={() => {
              void loadDashboard();
              selectView('dashboard');
            }}
            onError={setError}
          />
        )}
        {view === 'chains' && (
          <ChainViewer token={token} snapshots={snapshots} onError={setError} />
        )}
        {view === 'builder' && (
          <StrategyBuilder
            token={token}
            snapshots={snapshots}
            onError={setError}
            onCreated={(id) => {
              void loadDashboard();
              request<Analysis>(`/strategies/${id}/analysis`, token)
                .then((value) => {
                  setAnalysis(value);
                  setView('results');
                })
                .catch((caught) =>
                  setError(
                    caught instanceof Error
                      ? caught.message
                      : 'Strategy saved, but analysis failed.',
                  ),
                );
            }}
          />
        )}
        {view === 'results' && analysis && (
          <Results analysis={analysis} token={token} onError={setError} />
        )}
        {view === 'results' && !analysis && (
          <Empty
            title="Choose a saved strategy"
            text="Create or analyse a strategy from the dashboard to see its risk profile."
          />
        )}
      </section>
    </main>
  );
}

function AuthScreen({ onAuthenticated }: { onAuthenticated: (token: string) => void }) {
  const [mode, setMode] = useState<'login' | 'signup'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      const result = await request<{ accessToken: string }>(`/auth/${mode}`, '', {
        method: 'POST',
        body: JSON.stringify({ email, password }),
      });
      onAuthenticated(result.accessToken);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Authentication failed.');
    } finally {
      setBusy(false);
    }
  };
  return (
    <main className="grid min-h-screen place-items-center bg-slate-950 p-5">
      <form onSubmit={submit} className="w-full max-w-md rounded-2xl bg-white p-7 shadow-2xl">
        <div className="mb-6">
          <p className="text-sm font-semibold text-cyan-700">OPTIONLENS</p>
          <h1 className="mt-1 text-3xl font-bold">
            {mode === 'login' ? 'Welcome back' : 'Create your account'}
          </h1>
          <p className="mt-2 text-sm text-slate-500">
            Build and understand options strategies with your own snapshots.
          </p>
        </div>
        {error && <p className="mb-4 rounded-lg bg-rose-50 p-3 text-sm text-rose-700">{error}</p>}
        <label className="label">
          Email
          <input
            required
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className="field"
          />
        </label>
        <label className="label">
          Password
          <input
            required
            minLength={8}
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className="field"
          />
        </label>
        <button disabled={busy} className="primary w-full">
          {busy ? 'Please wait…' : mode === 'login' ? 'Log in' : 'Sign up'}
        </button>
        <button
          type="button"
          onClick={() => setMode(mode === 'login' ? 'signup' : 'login')}
          className="mt-4 w-full text-sm text-cyan-700"
        >
          {mode === 'login' ? 'Need an account? Sign up' : 'Already have an account? Log in'}
        </button>
      </form>
    </main>
  );
}

function Dashboard({
  strategies,
  snapshots,
  onBuild,
  onAnalyse,
}: {
  strategies: Strategy[];
  snapshots: Snapshot[];
  onBuild: () => void;
  onAnalyse: (id: string) => void;
}) {
  return (
    <>
      <div className="mb-7 grid gap-4 sm:grid-cols-3">
        <Metric label="Saved strategies" value={strategies.length} />
        <Metric label="Uploaded snapshots" value={snapshots.length} />
        <Metric
          label="Tracked symbols"
          value={new Set(snapshots.map((snapshot) => snapshot.symbol)).size}
        />
      </div>
      <div className="grid gap-6 xl:grid-cols-[1.5fr_1fr]">
        <section className="card">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="font-semibold">Saved strategies</h2>
            <button onClick={onBuild} className="primary">
              New strategy
            </button>
          </div>
          {strategies.length === 0 ? (
            <Empty
              title="No saved strategies"
              text="Upload an option chain, then build your first strategy."
            />
          ) : (
            <div className="divide-y divide-slate-100">
              {strategies.map((strategy) => (
                <div
                  key={strategy.id}
                  className="flex flex-wrap items-center justify-between gap-3 py-4"
                >
                  <div>
                    <p className="font-medium">{strategy.name}</p>
                    <p className="text-xs text-slate-500">
                      {strategy.preset?.replaceAll('_', ' ') ?? 'Custom strategy'}
                    </p>
                  </div>
                  <button onClick={() => onAnalyse(strategy.id)} className="secondary">
                    View analysis
                  </button>
                </div>
              ))}
            </div>
          )}
        </section>
        <section className="card">
          <h2 className="mb-4 font-semibold">Recent snapshots</h2>
          {snapshots.length === 0 ? (
            <Empty title="No uploads yet" text="Your uploaded option chains will appear here." />
          ) : (
            <div className="space-y-3">
              {snapshots.slice(0, 5).map((snapshot) => (
                <div key={snapshot._id ?? snapshot.id} className="rounded-lg bg-slate-50 p-3">
                  <p className="font-medium">{snapshot.symbol}</p>
                  <p className="text-xs text-slate-500">
                    Expiry {dateText(snapshot.expiry)} · {snapshot.contracts?.length ?? 0} contracts
                  </p>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </>
  );
}

function UploadForm({
  token,
  onDone,
  onError,
}: {
  token: string;
  onDone: () => void;
  onError: (value: string) => void;
}) {
  const [file, setFile] = useState<File | null>(null);
  const [spotPrice, setSpotPrice] = useState('');
  const [lotSize, setLotSize] = useState('');
  const [snapshotTime, setSnapshotTime] = useState('');
  const [busy, setBusy] = useState(false);
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!file) return onError('Choose a CSV file first.');
    const body = new FormData();
    body.append('file', file);
    body.append('spotPrice', spotPrice);
    body.append('lotSize', lotSize);
    body.append('snapshotTime', new Date(snapshotTime).toISOString());
    setBusy(true);
    try {
      await request('/option-chains/upload', token, { method: 'POST', body });
      onDone();
    } catch (caught) {
      onError(caught instanceof Error ? caught.message : 'Upload failed.');
    } finally {
      setBusy(false);
    }
  };
  return (
    <form onSubmit={submit} className="card max-w-2xl">
      <h2 className="text-lg font-semibold">Upload option chain CSV</h2>
      <p className="mb-6 mt-1 text-sm text-slate-500">
        Required columns: symbol, expiry, strike, type, ltp, bid, ask, oi.
      </p>
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="label">
          Spot price
          <input
            required
            min="0"
            step="any"
            value={spotPrice}
            onChange={(e) => setSpotPrice(e.target.value)}
            className="field"
          />
        </label>
        <label className="label">
          Lot size
          <input
            required
            min="1"
            type="number"
            value={lotSize}
            onChange={(e) => setLotSize(e.target.value)}
            className="field"
          />
        </label>
        <label className="label sm:col-span-2">
          Snapshot time
          <input
            required
            type="datetime-local"
            value={snapshotTime}
            onChange={(e) => setSnapshotTime(e.target.value)}
            className="field"
          />
        </label>
        <label className="label sm:col-span-2">
          CSV file
          <input
            required
            type="file"
            accept=".csv,text/csv"
            onChange={(e) => setFile(e.target.files?.[0] ?? null)}
            className="field file:mr-3 file:rounded-md file:border-0 file:bg-cyan-50 file:px-3 file:py-1.5 file:text-cyan-800"
          />
        </label>
      </div>
      <button disabled={busy} className="primary mt-6">
        {busy ? 'Uploading…' : 'Upload snapshot'}
      </button>
    </form>
  );
}

function ChainViewer({
  token,
  snapshots,
  onError,
}: {
  token: string;
  snapshots: Snapshot[];
  onError: (value: string) => void;
}) {
  const [symbol, setSymbol] = useState('');
  const [expiry, setExpiry] = useState('');
  const [type, setType] = useState('');
  const [quotes, setQuotes] = useState<Contract[]>([]);
  const [busy, setBusy] = useState(false);
  const symbols = useMemo(
    () => [...new Set(snapshots.map((snapshot) => snapshot.symbol))],
    [snapshots],
  );
  const search = async (event: FormEvent) => {
    event.preventDefault();
    if (!symbol) return onError('Select a symbol.');
    setBusy(true);
    try {
      const query = new URLSearchParams({
        symbol,
        ...(expiry ? { expiry } : {}),
        ...(type ? { type } : {}),
      });
      const data = await request<{ options: Contract[] }>(`/option-chains/options?${query}`, token);
      setQuotes(data.options);
    } catch (caught) {
      onError(caught instanceof Error ? caught.message : 'Could not load option chain.');
    } finally {
      setBusy(false);
    }
  };
  return (
    <section className="card">
      <h2 className="text-lg font-semibold">Option chain viewer</h2>
      <form onSubmit={search} className="my-5 grid gap-3 md:grid-cols-4">
        <select value={symbol} onChange={(e) => setSymbol(e.target.value)} className="field">
          <option value="">Symbol</option>
          {symbols.map((item) => (
            <option key={item}>{item}</option>
          ))}
        </select>
        <input
          value={expiry}
          onChange={(e) => setExpiry(e.target.value)}
          type="date"
          className="field"
        />
        <select value={type} onChange={(e) => setType(e.target.value)} className="field">
          <option value="">CE + PE</option>
          <option>CE</option>
          <option>PE</option>
        </select>
        <button className="primary">{busy ? 'Loading…' : 'View quotes'}</button>
      </form>
      {quotes.length === 0 ? (
        <Empty
          title="No quotes selected"
          text="Choose a symbol and apply optional expiry/type filters."
        />
      ) : (
        <QuoteTable quotes={quotes} />
      )}
    </section>
  );
}

function StrategyBuilder({
  token,
  snapshots,
  onError,
  onCreated,
}: {
  token: string;
  snapshots: Snapshot[];
  onError: (value: string) => void;
  onCreated: (id: string) => void;
}) {
  const [snapshotId, setSnapshotId] = useState('');
  const [name, setName] = useState('');
  const [preset, setPreset] = useState('');
  const [legs, setLegs] = useState<LegDraft[]>([]);
  const [busy, setBusy] = useState(false);
  const snapshot = snapshots.find((item) => (item._id ?? item.id) === snapshotId);
  const contracts = snapshot?.contracts ?? [];
  const strikes = [...new Set(contracts.map((contract) => contract.strike))].sort((a, b) => a - b);
  const addLeg = () => {
    if (legs.length < 4 && strikes.length)
      setLegs([...legs, { side: 'BUY', type: 'CE', strike: strikes[0]!, lots: 1 }]);
  };
  const usePreset = (value: string) => {
    setPreset(value);
    if (!snapshot) return;
    const calls = contracts
      .filter((contract) => contract.type === 'CE')
      .sort((a, b) => a.strike - b.strike);
    const puts = contracts
      .filter((contract) => contract.type === 'PE')
      .sort((a, b) => a.strike - b.strike);
    if (value === 'BULL_CALL_SPREAD' && calls.length >= 2)
      setLegs([
        { side: 'BUY', type: 'CE', strike: calls[0]!.strike, lots: 1 },
        { side: 'SELL', type: 'CE', strike: calls[1]!.strike, lots: 1 },
      ]);
    if (value === 'LONG_STRADDLE') {
      const strike = strikes.find(
        (item) =>
          calls.some((call) => call.strike === item) && puts.some((put) => put.strike === item),
      );
      if (strike !== undefined)
        setLegs([
          { side: 'BUY', type: 'CE', strike, lots: 1 },
          { side: 'BUY', type: 'PE', strike, lots: 1 },
        ]);
    }
    if (value === 'IRON_CONDOR' && puts.length >= 2 && calls.length >= 2)
      setLegs([
        { side: 'BUY', type: 'PE', strike: puts[0]!.strike, lots: 1 },
        { side: 'SELL', type: 'PE', strike: puts[1]!.strike, lots: 1 },
        { side: 'SELL', type: 'CE', strike: calls[calls.length - 2]!.strike, lots: 1 },
        { side: 'BUY', type: 'CE', strike: calls[calls.length - 1]!.strike, lots: 1 },
      ]);
  };
  const updateLeg = (index: number, patch: Partial<LegDraft>) =>
    setLegs(legs.map((leg, current) => (current === index ? { ...leg, ...patch } : leg)));
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!snapshot || legs.length < 1) return onError('Choose a snapshot and add 1–4 legs.');
    setBusy(true);
    try {
      const result = await request<{ id: string }>('/strategies', token, {
        method: 'POST',
        body: JSON.stringify({ name, snapshotId, ...(preset ? { preset } : {}), legs }),
      });
      onCreated(result.id);
    } catch (caught) {
      onError(caught instanceof Error ? caught.message : 'Could not save strategy.');
    } finally {
      setBusy(false);
    }
  };
  return (
    <form onSubmit={submit} className="card">
      <h2 className="text-lg font-semibold">Build a strategy</h2>
      <p className="mb-5 mt-1 text-sm text-slate-500">
        Leg prices are always resolved from your selected uploaded snapshot.
      </p>
      <div className="grid gap-4 md:grid-cols-2">
        <label className="label">
          Strategy name
          <input
            required
            value={name}
            onChange={(e) => setName(e.target.value)}
            className="field"
            placeholder="e.g. NIFTY bullish spread"
          />
        </label>
        <label className="label">
          Option chain snapshot
          <select
            required
            value={snapshotId}
            onChange={(e) => {
              setSnapshotId(e.target.value);
              setLegs([]);
            }}
            className="field"
          >
            <option value="">Choose snapshot</option>
            {snapshots.map((item) => (
              <option key={item._id ?? item.id} value={item._id ?? item.id}>
                {item.symbol} · {dateText(item.expiry)}
              </option>
            ))}
          </select>
        </label>
        <label className="label md:col-span-2">
          Preset
          <select value={preset} onChange={(e) => usePreset(e.target.value)} className="field">
            <option value="">Custom</option>
            <option value="BULL_CALL_SPREAD">Bull Call Spread</option>
            <option value="LONG_STRADDLE">Long Straddle</option>
            <option value="IRON_CONDOR">Iron Condor</option>
          </select>
        </label>
      </div>
      {!snapshot ? (
        <div className="mt-6 rounded-xl bg-slate-50 p-5 text-sm text-slate-500">
          Select an uploaded snapshot to choose contracts.
        </div>
      ) : (
        <div className="mt-6 space-y-3">
          {legs.map((leg, index) => (
            <div
              key={index}
              className="grid items-end gap-2 rounded-xl border border-slate-200 p-3 sm:grid-cols-5"
            >
              <label className="label">
                Direction
                <select
                  value={leg.side}
                  onChange={(e) => updateLeg(index, { side: e.target.value as LegDraft['side'] })}
                  className="field"
                >
                  <option>BUY</option>
                  <option>SELL</option>
                </select>
              </label>
              <label className="label">
                Type
                <select
                  value={leg.type}
                  onChange={(e) => updateLeg(index, { type: e.target.value as LegDraft['type'] })}
                  className="field"
                >
                  <option>CE</option>
                  <option>PE</option>
                </select>
              </label>
              <label className="label">
                Strike
                <select
                  value={leg.strike}
                  onChange={(e) => updateLeg(index, { strike: Number(e.target.value) })}
                  className="field"
                >
                  {strikes.map((strike) => (
                    <option key={strike} value={strike}>
                      {strike}
                    </option>
                  ))}
                </select>
              </label>
              <label className="label">
                Lots
                <input
                  min="1"
                  type="number"
                  value={leg.lots}
                  onChange={(e) => updateLeg(index, { lots: Number(e.target.value) })}
                  className="field"
                />
              </label>
              <button
                type="button"
                onClick={() => setLegs(legs.filter((_, current) => current !== index))}
                className="secondary"
              >
                Remove
              </button>
            </div>
          ))}
          <button type="button" disabled={legs.length >= 4} onClick={addLeg} className="secondary">
            + Add leg
          </button>
        </div>
      )}
      <button disabled={busy || !snapshot} className="primary mt-6">
        {busy ? 'Saving…' : 'Save & analyse strategy'}
      </button>
    </form>
  );
}

function Results({
  analysis,
  token,
  onError,
}: {
  analysis: Analysis;
  token: string;
  onError: (value: string) => void;
}) {
  const [explanation, setExplanation] = useState('');
  const [busy, setBusy] = useState(false);
  const explain = async () => {
    setBusy(true);
    try {
      const result = await request<{ explanation: string }>(
        `/strategies/${analysis.strategy.id}/explain`,
        token,
        { method: 'POST' },
      );
      setExplanation(result.explanation);
    } catch (caught) {
      onError(caught instanceof Error ? caught.message : 'Could not generate explanation.');
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-semibold">{analysis.strategy.name}</h2>
          <p className="text-sm text-slate-500">
            {analysis.snapshot.symbol} · spot {money(analysis.snapshot.spotPrice)} · expiry{' '}
            {dateText(analysis.snapshot.expiry)}
          </p>
        </div>
        <button onClick={() => void explain()} disabled={busy} className="primary">
          {busy ? 'Explaining…' : 'Explain this strategy'}
        </button>
      </div>
      {explanation && (
        <section className="mb-6 rounded-2xl border border-cyan-200 bg-cyan-50 p-5">
          <p className="mb-2 text-sm font-semibold text-cyan-800">
            Educational strategy explanation
          </p>
          <p className="text-sm leading-6 text-slate-700">{explanation}</p>
        </section>
      )}
      <div className="mb-6 grid gap-4 sm:grid-cols-3">
        <Metric label="Maximum profit" value={displayValue(analysis.maximumProfit)} />
        <Metric label="Maximum loss" value={displayValue(analysis.maximumLoss)} tone="loss" />
        <Metric
          label="Breakevens"
          value={
            analysis.breakevens.length
              ? analysis.breakevens.map((value) => money(value)).join(', ')
              : '—'
          }
        />
      </div>
      <div className="grid gap-6 xl:grid-cols-2">
        <section className="card">
          <h3 className="mb-4 font-semibold">Expiry payoff</h3>
          <LineChart points={analysis.expiryPayoff} color="#0e7490" />
        </section>
        <section className="card">
          <h3 className="mb-4 font-semibold">Today’s theoretical P&L</h3>
          <LineChart points={analysis.todayTheoreticalPnl} color="#7c3aed" />
        </section>
      </div>
      <section className="card mt-6">
        <h3 className="mb-4 font-semibold">Net Greeks</h3>
        <GreekGrid greeks={analysis.netGreeks} />
      </section>
      <section className="card mt-6 overflow-x-auto">
        <h3 className="mb-4 font-semibold">Leg analytics</h3>
        <table className="min-w-full text-left text-sm">
          <thead className="border-b text-xs uppercase text-slate-500">
            <tr>
              <th className="pb-3">Leg</th>
              <th className="pb-3">Entry / LTP</th>
              <th className="pb-3">IV</th>
              <th className="pb-3">Delta</th>
              <th className="pb-3">Theta/day</th>
              <th className="pb-3">Vega</th>
            </tr>
          </thead>
          <tbody>
            {analysis.legs.map((leg, index) => (
              <tr key={index} className="border-b border-slate-100">
                <td className="py-3 font-medium">
                  {leg.side} {leg.type} {leg.strike} × {leg.lots}
                </td>
                <td>
                  {money(leg.entryPrice)} / {money(leg.marketPrice)}
                </td>
                <td>
                  {leg.iv.success
                    ? `${((leg.iv.impliedVolatility ?? 0) * 100).toFixed(2)}%`
                    : `Unavailable${leg.iv.reason ? ` (${leg.iv.reason})` : ''}`}
                </td>
                <td>{leg.greeks?.delta.toFixed(4) ?? '—'}</td>
                <td>{leg.greeks?.theta.toFixed(4) ?? '—'}</td>
                <td>{leg.greeks?.vega.toFixed(4) ?? '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </>
  );
}

function QuoteTable({ quotes }: { quotes: Contract[] }) {
  return (
    <div className="overflow-x-auto">
      <table className="min-w-full text-left text-sm">
        <thead className="border-b text-xs uppercase text-slate-500">
          <tr>
            <th className="pb-3">Strike</th>
            <th className="pb-3">Type</th>
            <th className="pb-3">LTP</th>
            <th className="pb-3">Bid</th>
            <th className="pb-3">Ask</th>
            <th className="pb-3">OI</th>
          </tr>
        </thead>
        <tbody>
          {quotes.map((quote) => (
            <tr key={`${quote.strike}-${quote.type}`} className="border-b border-slate-100">
              <td className="py-3 font-medium">{quote.strike}</td>
              <td>
                <span
                  className={`rounded px-2 py-1 text-xs font-semibold ${quote.type === 'CE' ? 'bg-emerald-50 text-emerald-700' : 'bg-rose-50 text-rose-700'}`}
                >
                  {quote.type}
                </span>
              </td>
              <td>{money(quote.ltp)}</td>
              <td>{money(quote.bid)}</td>
              <td>{money(quote.ask)}</td>
              <td>{quote.oi.toLocaleString()}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
function LineChart({ points, color }: { points: Point[]; color: string }) {
  if (!points.length)
    return <Empty title="No curve data" text="Analysis did not return curve points." />;
  const width = 600;
  const height = 230;
  const xs = points.map((point) => point.underlyingPrice);
  const ys = points.map((point) => point.pnl);
  const minX = Math.min(...xs);
  const maxX = Math.max(...xs);
  const minY = Math.min(...ys, 0);
  const maxY = Math.max(...ys, 0);
  const x = (value: number) => ((value - minX) / (maxX - minX || 1)) * width;
  const y = (value: number) => height - ((value - minY) / (maxY - minY || 1)) * height;
  const path = points
    .map((point, index) => `${index ? 'L' : 'M'}${x(point.underlyingPrice)},${y(point.pnl)}`)
    .join(' ');
  return (
    <div>
      <svg viewBox={`0 0 ${width} ${height}`} className="h-56 w-full overflow-visible">
        <line x1="0" x2={width} y1={y(0)} y2={y(0)} stroke="#cbd5e1" strokeDasharray="4 4" />
        <path d={path} fill="none" stroke={color} strokeWidth="3" strokeLinejoin="round" />
      </svg>
      <div className="flex justify-between text-xs text-slate-500">
        <span>{money(minX)}</span>
        <span>Underlying price</span>
        <span>{money(maxX)}</span>
      </div>
    </div>
  );
}
function GreekGrid({ greeks }: { greeks: Greeks }) {
  return (
    <div className="grid gap-3 sm:grid-cols-4">
      {Object.entries(greeks).map(([key, value]) => (
        <div key={key} className="rounded-xl bg-slate-50 p-4">
          <p className="text-xs uppercase tracking-wide text-slate-500">{key}</p>
          <p className="mt-1 text-lg font-semibold">{value.toFixed(4)}</p>
        </div>
      ))}
    </div>
  );
}
function Metric({ label, value, tone }: { label: string; value: string | number; tone?: 'loss' }) {
  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
      <p className="text-sm text-slate-500">{label}</p>
      <p
        className={`mt-2 text-xl font-bold ${tone === 'loss' ? 'text-rose-700' : 'text-slate-900'}`}
      >
        {value}
      </p>
    </div>
  );
}
function Empty({ title, text }: { title: string; text: string }) {
  return (
    <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50 p-6 text-center">
      <p className="font-medium text-slate-700">{title}</p>
      <p className="mt-1 text-sm text-slate-500">{text}</p>
    </div>
  );
}
function money(value: number) {
  return new Intl.NumberFormat('en-IN', { maximumFractionDigits: 2 }).format(value);
}
function displayValue(value: number | 'unlimited') {
  return value === 'unlimited' ? 'Unlimited' : money(value);
}
function dateText(value: string) {
  return new Date(value).toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}
