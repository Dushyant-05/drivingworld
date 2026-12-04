'use client';

import dynamic from 'next/dynamic';

const OpenRoadGame = dynamic(() => import('@/src/App'), {
  ssr: false,
  loading: () => (
    <div className="w-screen h-screen bg-[#090C12] flex flex-col items-center justify-center text-slate-200 select-none">
      <div className="font-[family-name:var(--font-display)] text-3xl font-bold tracking-[0.2em] text-white">
        OPENROAD
      </div>
      <div className="mt-2 text-xs tracking-[0.24em] text-amber-400">
        LOADING MOUNTAIN HIGHWAY
      </div>
    </div>
  ),
});

export default function HomePage() {
  return <OpenRoadGame />;
}
