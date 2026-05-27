'use client';

import { useEffect, useState } from 'react';
import { PieChart, Pie, Cell, Tooltip, Legend, ResponsiveContainer } from 'recharts';

type AnalysisResult = {
  recipeName: string;
  macros: { calories: number; protein: number; carbs: number; fat: number; fiber: number; sugar: number };
  deficiencies: string[];
  goal: { label: 'bulking' | 'maintaining' | 'cutting'; reasons: string[] };
  nutrition?: {
    macronutrients: NutrientItem[];
    limitThese: NutrientItem[];
    getEnoughOfThese: NutrientItem[];
    vitamins: NutrientItem[];
    minerals: NutrientItem[];
  };
};

type NutrientItem = {
  name: string;
  amount: number;
  unit: string;
  dailyValuePercent: number;
  dailyTarget: string;
  note?: string;
};

const GOAL_STYLES = {
  bulking: { bg: 'bg-indigo-50', border: 'border-indigo-200', text: 'text-indigo-700', badge: 'bg-indigo-100 text-indigo-800', icon: '💪' },
  maintaining: { bg: 'bg-amber-50', border: 'border-amber-200', text: 'text-amber-700', badge: 'bg-amber-100 text-amber-800', icon: '⚖️' },
  cutting: { bg: 'bg-emerald-50', border: 'border-emerald-200', text: 'text-emerald-700', badge: 'bg-emerald-100 text-emerald-800', icon: '🔥' },
};

const MACROS = [
  { key: 'protein', label: 'Protein', color: '#6366f1' },
  { key: 'carbs', label: 'Carbs', color: '#f59e0b' },
  { key: 'fat', label: 'Fat', color: '#ef4444' },
  { key: 'fiber', label: 'Fiber', color: '#10b981' },
  { key: 'sugar', label: 'Sugar', color: '#ec4899' },
] as const;

const pctClass = (pct: number) => {
  if (pct >= 100) return 'text-emerald-700';
  if (pct >= 50) return 'text-amber-700';
  return 'text-slate-700';
};

const formatAmount = (value: number) => (Number.isInteger(value) ? String(value) : value.toFixed(1));
const getErrorMessage = (err: unknown, fallback: string) => (err instanceof Error ? err.message : fallback);

function NutrientSection({
  title,
  subtitle,
  items,
}: {
  title: string;
  subtitle?: string;
  items: NutrientItem[];
}) {
  if (!items?.length) return null;

  return (
    <div className="rounded-xl border border-slate-200 bg-white p-4">
      <div className="mb-3">
        <h4 className="text-sm font-semibold uppercase tracking-wider text-slate-700">{title}</h4>
        {subtitle && <p className="text-xs text-slate-500 mt-1">{subtitle}</p>}
      </div>
      <ul className="space-y-2">
        {items.map((item) => (
          <li key={`${title}-${item.name}`} className="rounded-lg bg-slate-50 px-3 py-2">
            <div className="flex items-baseline justify-between gap-3">
              <span className="text-sm font-medium text-slate-800">{item.name}</span>
              <div className="text-right">
                <p className="text-sm font-semibold text-slate-900">{formatAmount(item.amount)}{item.unit}</p>
                {item.dailyValuePercent > 0 && (
                  <p className={`text-xs font-semibold ${pctClass(item.dailyValuePercent)}`}>{item.dailyValuePercent}%</p>
                )}
              </div>
            </div>
            {item.dailyTarget && <p className="mt-0.5 text-xs text-slate-500">{item.dailyTarget}</p>}
            {item.note && <p className="mt-0.5 text-xs text-slate-500">{item.note}</p>}
          </li>
        ))}
      </ul>
    </div>
  );
}

export default function Home() {
  const [url, setUrl] = useState('');
  const [accessCode, setAccessCode] = useState('');
  const [authLoading, setAuthLoading] = useState(false);
  const [authChecked, setAuthChecked] = useState(false);
  const [unlocked, setUnlocked] = useState(false);
  const [authError, setAuthError] = useState('');
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<AnalysisResult | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    const checkAuth = async () => {
      try {
        const res = await fetch('/api/auth', { method: 'GET', cache: 'no-store' });
        const data = await res.json();
        setUnlocked(Boolean(data?.authorized));
      } catch {
        setUnlocked(false);
      } finally {
        setAuthChecked(true);
      }
    };

    checkAuth();
  }, []);

  const handleUnlock = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthLoading(true);
    setAuthError('');

    try {
      const res = await fetch('/api/auth', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ accessCode }),
      });

      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data?.error || 'Invalid access code.');
      }

      setUnlocked(true);
      setAccessCode('');
    } catch (err: unknown) {
      setAuthError(getErrorMessage(err, 'Failed to unlock site.'));
    } finally {
      setAuthLoading(false);
    }
  };

  const handleAnalyze = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError('');
    setResult(null);
    try {
      const res = await fetch('/api/analyze', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data?.error || 'Failed to analyze the URL.');
      }
      setResult(await res.json());
    } catch (err: unknown) {
      setError(getErrorMessage(err, 'Something went wrong.'));
    } finally {
      setLoading(false);
    }
  };

  const pieData = result
    ? MACROS.map(({ key, label }) => ({ name: label, value: result.macros[key] }))
    : [];

  return (
    <main className="min-h-screen bg-linear-to-br from-slate-50 to-slate-100 flex flex-col items-center px-4 py-16 font-sans text-gray-900">
      <div className="w-full max-w-2xl space-y-10">

        <div className="text-center space-y-2">
          <div className="inline-flex items-center justify-center w-14 h-14 rounded-2xl bg-black mb-3">
            <span className="text-2xl">🥗</span>
          </div>
          <h1 className="text-5xl font-extrabold tracking-tight">PrepAnalyzer</h1>
          <p className="text-slate-500 text-lg">Paste a recipe URL to see its full nutritional breakdown.</p>
        </div>

        {authChecked && !unlocked && (
          <form onSubmit={handleUnlock} className="space-y-2 bg-white border border-slate-200 rounded-xl p-4">
            <p className="text-sm font-semibold text-slate-700">Enter your friend access code</p>
            <div className="flex gap-2">
              <input
                type="password"
                required
                value={accessCode}
                onChange={(e) => setAccessCode(e.target.value)}
                placeholder="Access code"
                className="flex-1 px-4 py-3 rounded-xl border border-slate-200 bg-white focus:outline-none focus:ring-2 focus:ring-black text-sm"
              />
              <button
                type="submit"
                disabled={authLoading || !accessCode.trim()}
                className="px-6 py-3 bg-black text-white text-sm font-semibold rounded-xl hover:bg-slate-800 disabled:opacity-40 transition-colors"
              >
                {authLoading ? 'Unlocking…' : 'Unlock'}
              </button>
            </div>
            {authError && <p className="text-sm text-red-600">{authError}</p>}
          </form>
        )}

        {authChecked && unlocked && (
          <form onSubmit={handleAnalyze} className="flex gap-2">
            <input
              type="url"
              required
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              placeholder="https://example.com/recipe"
              className="flex-1 px-4 py-3 rounded-xl border border-slate-200 bg-white focus:outline-none focus:ring-2 focus:ring-black text-sm"
            />
            <button
              type="submit"
              disabled={loading}
              className="px-6 py-3 bg-black text-white text-sm font-semibold rounded-xl hover:bg-slate-800 disabled:opacity-40 transition-colors"
            >
              {loading ? 'Analyzing…' : 'Analyze'}
            </button>
          </form>
        )}

        {!authChecked && (
          <div className="bg-white border border-slate-200 rounded-xl p-4 text-sm text-slate-600">Checking access…</div>
        )}

        {error && (
          <div className="flex items-center gap-2 px-4 py-3 bg-red-50 border border-red-200 text-red-700 rounded-xl text-sm font-medium">
            <span>⚠️</span> {error}
          </div>
        )}

        {result && (
          <div className="bg-white rounded-2xl border border-slate-200 shadow-md overflow-hidden">
            <div className="bg-black text-white px-6 py-5 flex items-center justify-between">
              <h2 className="text-xl font-bold truncate">{result.recipeName}</h2>
              <div className="text-right shrink-0 ml-4">
                <span className="text-3xl font-extrabold">{result.macros.calories}</span>
                <span className="text-slate-400 text-sm ml-1">kcal</span>
              </div>
            </div>

            <div className="p-6 space-y-6">
              <div className="grid grid-cols-3 sm:grid-cols-5 gap-3">
                {MACROS.map(({ key, label, color }) => (
                  <div key={key} className="flex flex-col items-center gap-1 p-3 rounded-xl bg-slate-50 border-t-4" style={{ borderColor: color }}>
                    <span className="text-xs text-slate-500 font-medium">{label}</span>
                    <span className="text-lg font-bold">{result.macros[key]}g</span>
                  </div>
                ))}
              </div>

              <div>
                <p className="text-sm font-semibold text-slate-500 uppercase tracking-wider mb-3">Macro Breakdown</p>
                <ResponsiveContainer width="100%" height={320}>
                  <PieChart>
                    <Pie
                      data={pieData}
                      cx="50%" cy="45%"
                      innerRadius={65} outerRadius={105}
                      paddingAngle={3}
                      dataKey="value"
                      label={({ name, percent }) => `${name} ${((percent ?? 0) * 100).toFixed(0)}%`}
                      labelLine={false}
                    >
                      {MACROS.map(({ label, color }) => <Cell key={label} fill={color} />)}
                    </Pie>
                    <Tooltip formatter={(val) => [`${val}g`]} />
                    <Legend iconType="circle" iconSize={10} wrapperStyle={{ paddingTop: 24 }} />
                  </PieChart>
                </ResponsiveContainer>
              </div>

              {result.deficiencies.length > 0 && (
                <div className="bg-red-50 border border-red-100 rounded-xl p-4">
                  <p className="text-sm font-semibold text-red-700 uppercase tracking-wider mb-2">Nutrient Gaps</p>
                  <ul className="space-y-1">
                    {result.deficiencies.map((d, i) => (
                      <li key={i} className="flex items-center gap-2 text-sm text-red-600">
                        <span className="w-1.5 h-1.5 rounded-full bg-red-500 shrink-0" />
                        {d}
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {result.goal && (() => {
                const s = GOAL_STYLES[result.goal.label];
                return (
                  <div className={`${s.bg} border ${s.border} rounded-xl p-4 space-y-2`}>
                    <div className="flex items-center gap-2">
                      <span className="text-lg">{s.icon}</span>
                      <p className={`text-sm font-semibold ${s.text} uppercase tracking-wider`}>Best for</p>
                      <span className={`ml-auto px-2.5 py-0.5 rounded-full text-xs font-bold ${s.badge} capitalize`}>
                        {result.goal.label}
                      </span>
                    </div>
                    <ul className="space-y-1">
                      {result.goal.reasons.map((r, i) => (
                        <li key={i} className={`flex items-start gap-2 text-sm ${s.text}`}>
                          <span className="mt-1 w-1.5 h-1.5 rounded-full bg-current shrink-0" />
                          {r}
                        </li>
                      ))}
                    </ul>
                  </div>
                );
              })()}

              {result.nutrition && (
                <div className="space-y-4 rounded-xl border border-slate-200 bg-slate-50 p-4">
                  <div>
                    <h3 className="text-base font-bold text-slate-900">Nutrition Breakdown</h3>
                    <p className="text-sm text-slate-500">Per serving nutritional contribution to daily values.</p>
                  </div>

                  <NutrientSection
                    title="Macronutrients"
                    items={result.nutrition.macronutrients}
                  />

                  <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                    <NutrientSection
                      title="Limit These"
                      items={result.nutrition.limitThese}
                    />
                    <NutrientSection
                      title="Get Enough Of These"
                      items={result.nutrition.getEnoughOfThese}
                    />
                  </div>

                  <div>
                    <h4 className="mb-2 text-sm font-semibold uppercase tracking-wider text-slate-700">Vitamins & Minerals</h4>
                    <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                      <NutrientSection
                        title="Vitamins"
                        items={result.nutrition.vitamins}
                      />
                      <NutrientSection
                        title="Minerals"
                        items={result.nutrition.minerals}
                      />
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </main>
  );
}
