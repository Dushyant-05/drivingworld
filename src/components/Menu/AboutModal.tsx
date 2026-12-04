'use client';

import { X } from 'lucide-react';

interface AboutModalProps {
  isTouchDevice: boolean;
  onClose: () => void;
}

export default function AboutModal({ isTouchDevice, onClose }: AboutModalProps) {
  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center p-4 bg-black/65">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="about-title"
        className="w-full max-w-lg max-h-[90dvh] overflow-y-auto touch-pan-y rounded-2xl bg-[#0E131D] border border-white/12 p-5 sm:p-7 shadow-2xl text-slate-100"
      >
        <div className="flex items-center justify-between pb-4 border-b border-white/10">
          <h2
            id="about-title"
            className="font-[family-name:var(--font-display)] text-xl font-bold tracking-wide text-white"
          >
            About OPENROAD
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-lg text-slate-400 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
            aria-label="Close About"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="mt-5 space-y-4 text-sm leading-relaxed text-slate-300">
          <p>
            <strong className="text-white">OPENROAD</strong> is a browser-based
            open-world driving simulator engineered with Three.js, React Three
            Fiber, and Rapier3D physics. Explore Assam countryside, tea gardens,
            Northeast mountain ghats, a four-lane National Highway with toll
            plaza and dhabas, and a lively Indian bazaar town under Left-Hand
            Traffic rules.
          </p>

          <div className="pt-3 border-t border-white/10">
            <div className="text-xs font-medium text-slate-400 mb-2.5">
              Driving Controls
            </div>
            {isTouchDevice ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-y-2 gap-x-4 text-xs">
                <div className="flex justify-between">
                  <span className="text-slate-400">Steer Left / Right</span>
                  <span className="font-mono text-white">Bottom Left Pads</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-400">Accelerate</span>
                  <span className="font-mono text-white">GAS Pedal</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-400">Brake / Reverse</span>
                  <span className="font-mono text-white">BRAKE Pedal</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-400">Handbrake Drift</span>
                  <span className="font-mono text-white">HB Button</span>
                </div>
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-y-2 gap-x-4 text-xs">
                <div className="flex justify-between">
                  <span className="text-slate-400">Accelerate</span>
                  <span className="font-mono text-white">W / Up</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-400">Brake / Reverse</span>
                  <span className="font-mono text-white">S / Down</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-400">Steer Left / Right</span>
                  <span className="font-mono text-white">A / D</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-400">Handbrake Drift</span>
                  <span className="font-mono text-white">Space</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-400">Switch Camera</span>
                  <span className="font-mono text-white">C</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-400">Reset to Highway</span>
                  <span className="font-mono text-white">R</span>
                </div>
              </div>
            )}
          </div>

          <div className="pt-3 border-t border-white/10 text-xs text-slate-400 flex items-center justify-between">
            <span>Vehicle: APEX GT-R</span>
            <span>Mass: 1,480 kg · 6-Speed Auto</span>
          </div>
        </div>

        <div className="mt-7 pt-4 border-t border-white/10 flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="px-5 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-[#090C12] text-xs font-semibold tracking-wider transition-colors cursor-pointer"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
}
