'use client';

import { ComponentType, useEffect, useState } from 'react';
import { RefreshCw } from 'lucide-react';

export default function HomePage() {
  const [AppComponent, setAppComponent] = useState<ComponentType<Record<string, never>> | null>(null);
  const [loadingError, setLoadingError] = useState<string | null>(null);
  const [retryKey, setRetryKey] = useState(0);

  useEffect(() => {
    let cancelled = false;

    async function loadAppBundle() {
      const maxAttempts = 3;
      for (let attempt = 1; attempt <= maxAttempts; attempt++) {
        try {
          const mod = await import('@/src/App');
          if (!cancelled) {
            setAppComponent(() => mod.default);
          }
          return;
        } catch (err: unknown) {
          console.warn(`[OpenRoad] Failed to load application bundle (attempt ${attempt}/${maxAttempts}):`, err);
          if (attempt === maxAttempts) {
            if (!cancelled) {
              const msg = err instanceof Error ? err.message : String(err);
              setLoadingError(msg);
            }
          } else {
            await new Promise((res) => setTimeout(res, 600 * attempt));
          }
        }
      }
    }

    loadAppBundle();

    return () => {
      cancelled = true;
    };
  }, [retryKey]);

  if (loadingError) {
    return (
      <div className="w-screen h-screen bg-[#090C12] flex flex-col items-center justify-center p-6 text-slate-200 select-none">
        <div className="max-w-md w-full bg-slate-900/90 border border-slate-800 rounded-2xl p-6 text-center shadow-2xl backdrop-blur-md">
          <div className="font-[family-name:var(--font-display)] text-2xl font-bold tracking-[0.2em] text-amber-400 mb-2">
            OPENROAD
          </div>
          <div className="text-xs uppercase tracking-widest text-slate-400 mb-4">
            Connection Synchronized
          </div>
          <p className="text-sm text-slate-300 mb-6 leading-relaxed">
            The driving simulation environment has updated. Click below to load the updated highway engine.
          </p>
          <button
            onClick={() => {
              setLoadingError(null);
              setRetryKey((k) => k + 1);
            }}
            className="w-full py-3.5 px-6 bg-gradient-to-r from-amber-500 to-amber-600 hover:from-amber-400 hover:to-amber-500 text-slate-950 font-bold rounded-xl transition-all shadow-lg shadow-amber-500/20 active:scale-[0.98] flex items-center justify-center gap-2 cursor-pointer"
          >
            <RefreshCw className="w-4 h-4" />
            Resume Driving Simulation
          </button>
        </div>
      </div>
    );
  }

  if (!AppComponent) {
    return (
      <div className="w-screen h-screen bg-[#090C12] flex flex-col items-center justify-center text-slate-200 select-none">
        <div className="font-[family-name:var(--font-display)] text-3xl font-bold tracking-[0.2em] text-white">
          OPENROAD
        </div>
        <div className="mt-2 text-xs tracking-[0.24em] text-amber-400 animate-pulse">
          LOADING MOUNTAIN HIGHWAY
        </div>
      </div>
    );
  }

  return <AppComponent />;
}

