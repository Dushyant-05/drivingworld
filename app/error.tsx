'use client';

import { useEffect } from 'react';

export default function Error({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    if (
      error.message &&
      (error.message.includes('ChunkLoadError') ||
        error.message.includes('Loading chunk') ||
        error.message.includes('app-pages-internals'))
    ) {
      window.location.reload();
    }
  }, [error]);

  return (
    <div className="flex h-screen w-screen flex-col items-center justify-center bg-[#090C12] text-slate-100 font-sans">
      <div className="max-w-md p-8 text-center bg-slate-900/80 border border-slate-800 rounded-2xl shadow-2xl">
        <h2 className="text-xl font-bold tracking-tight text-amber-400 mb-3">Application Update Detected</h2>
        <p className="text-sm text-slate-300 mb-6">
          The driving simulator has been updated or reconnected. Click below to reload and resume driving.
        </p>
        <button
          onClick={() => window.location.reload()}
          className="px-6 py-3 bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold rounded-xl transition-all shadow-lg hover:shadow-amber-500/25"
        >
          Reload Simulation
        </button>
      </div>
    </div>
  );
}
