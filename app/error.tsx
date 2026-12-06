'use client';

import { useEffect } from 'react';
import { RefreshCw, RotateCcw } from 'lucide-react';

export default function ErrorBoundary({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error('[DrivingWorld] ErrorBoundary:', error);

    const isChunkError =
      error.message &&
      (error.message.includes('ChunkLoadError') ||
        error.message.includes('Loading chunk') ||
        error.message.includes('app-pages-internals') ||
        error.name === 'ChunkLoadError');

    if (isChunkError && typeof window !== 'undefined') {
      const reloadKey = 'drivingworld_chunk_reload_attempt';
      const lastAttempt =
        sessionStorage.getItem(reloadKey) ??
        sessionStorage.getItem('openroad_chunk_reload_attempt');
      const now = Date.now();

      // Only attempt automatic reload once every 15 seconds to prevent reload loops
      if (!lastAttempt || now - parseInt(lastAttempt, 10) > 15000) {
        sessionStorage.setItem(reloadKey, now.toString());
        window.location.reload();
      }
    }
  }, [error]);

  const handleReset = () => {
    try {
      reset();
    } catch {
      window.location.reload();
    }
  };

  return (
    <div className="flex h-screen w-screen flex-col items-center justify-center bg-[#090C12] text-slate-100 font-sans p-6 select-none">
      <div className="max-w-md w-full p-8 text-center bg-slate-900/90 border border-slate-800 rounded-2xl shadow-2xl backdrop-blur-md">
        <div className="font-[family-name:var(--font-display)] text-2xl font-bold tracking-[0.2em] text-amber-400 mb-2">
          DRIVINGWORLD
        </div>
        <h2 className="text-sm font-semibold tracking-wider text-slate-300 uppercase mb-3">
          Session Update Detected
        </h2>
        <p className="text-xs text-slate-400 mb-6 leading-relaxed">
          The driving simulator encountered a connection sync or bundle update. You can try reconnecting immediately or reloading the scene.
        </p>
        <div className="flex flex-col gap-3">
          <button
            onClick={handleReset}
            className="w-full px-6 py-3.5 bg-gradient-to-r from-amber-500 to-amber-600 hover:from-amber-400 hover:to-amber-500 text-slate-950 font-bold rounded-xl transition-all shadow-lg shadow-amber-500/20 active:scale-[0.98] flex items-center justify-center gap-2 cursor-pointer"
          >
            <RotateCcw className="w-4 h-4" />
            Resume Driving Session
          </button>
          <button
            onClick={() => window.location.reload()}
            className="w-full px-6 py-2.5 bg-slate-800/80 hover:bg-slate-700 text-slate-300 font-medium text-xs rounded-xl transition-all flex items-center justify-center gap-2 cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Reload Simulation Window
          </button>
        </div>
      </div>
    </div>
  );
}

