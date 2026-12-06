import Link from 'next/link';

export default function NotFound() {
  return (
    <main className="w-screen h-screen bg-[#090C12] flex flex-col items-center justify-center text-slate-200 px-6 text-center">
      <div className="font-[family-name:var(--font-display)] text-4xl font-bold tracking-[0.18em] text-white">
        404
      </div>
      <p className="mt-2 text-sm text-slate-400">
        This highway stretch could not be found.
      </p>
      <Link
        href="/"
        className="mt-6 px-5 py-2.5 rounded-lg bg-amber-500 text-slate-950 font-semibold text-sm hover:bg-amber-400 transition-colors"
      >
        Return to DRIVINGWORLD
      </Link>
    </main>
  );
}
