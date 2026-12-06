import {
  Compass,
  Car,
  Gamepad2,
  HelpCircle,
  Eye,
  ArrowUp,
  Gauge,
  Sparkles,
  Layers,
  MapPin,
  Trees,
  Building2,
  Shield,
  Smartphone,
  Keyboard,
} from 'lucide-react';

export default function HomepageContent() {
  return (
    <article className="relative z-10 w-full bg-[#090C12] text-slate-100 border-t border-white/[0.08]">
      <div className="max-w-6xl mx-auto px-5 sm:px-8 lg:px-12 py-16 sm:py-24 lg:py-28 space-y-20 sm:space-y-28">
        {/* Primary Page Header & Overview */}
        <header className="space-y-6 max-w-4xl">
          <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-amber-500/10 border border-amber-500/25 text-amber-400 text-xs font-semibold tracking-wider uppercase">
            <Sparkles className="w-3.5 h-3.5" />
            <span>Browser-Based 3D Driving Simulator</span>
          </div>
          <h1 className="font-[family-name:var(--font-display)] text-3xl sm:text-5xl lg:text-6xl font-bold tracking-tight text-white leading-[1.08]">
            DrivingWorld – Free Open World Driving Simulator
          </h1>
          <p className="text-base sm:text-lg lg:text-xl text-slate-300 leading-relaxed font-normal">
            DrivingWorld is a free, real-time 3D open-world driving simulator built directly for your web browser.
            Powered by high-performance Three.js rendering and multi-body Rapier physics, you can explore an expansive
            interconnected road network inspired by Assam and Northeast India—featuring rolling tea gardens, scenic
            mountain passes, multi-lane expressways, rural villages, and active ambient traffic without installing or
            downloading any software.
          </p>
        </header>

        {/* Section 1: Explore a Vast Open World */}
        <section aria-labelledby="heading-open-world" className="space-y-10">
          <div className="space-y-3">
            <div className="flex items-center gap-2 text-xs font-semibold tracking-widest text-amber-400 uppercase">
              <Compass className="w-4 h-4" />
              <span>Map &amp; Terrain System</span>
            </div>
            <h2
              id="heading-open-world"
              className="font-[family-name:var(--font-display)] text-2xl sm:text-4xl font-bold tracking-tight text-white"
            >
              Explore a Vast Open World
            </h2>
            <p className="text-sm sm:text-base text-slate-300 max-w-3xl leading-relaxed">
              Spanning a continuous 6.4 km × 6.4 km territorial basin (over 40 square kilometers of mapped terrain),
              DrivingWorld provides a seamless, interconnected road network designed for open-ended road exploration,
              technical hill climbs, and highway cruising.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5 sm:gap-6">
            <div className="p-6 rounded-2xl bg-[#0F1420]/70 border border-white/[0.08] hover:border-amber-500/30 transition-colors space-y-3">
              <div className="w-10 h-10 rounded-xl bg-amber-500/10 border border-amber-500/20 flex items-center justify-center text-amber-400">
                <MapPin className="w-5 h-5" />
              </div>
              <h3 className="text-lg font-semibold text-white tracking-wide">Scenic Mountain Roads</h3>
              <p className="text-xs sm:text-sm text-slate-400 leading-relaxed">
                Climb twisting mountain ghats and hairpin corners overlooking deep valleys, demanding balanced throttle
                modulation, smooth steering inputs, and precise braking.
              </p>
            </div>

            <div className="p-6 rounded-2xl bg-[#0F1420]/70 border border-white/[0.08] hover:border-amber-500/30 transition-colors space-y-3">
              <div className="w-10 h-10 rounded-xl bg-amber-500/10 border border-amber-500/20 flex items-center justify-center text-amber-400">
                <Layers className="w-5 h-5" />
              </div>
              <h3 className="text-lg font-semibold text-white tracking-wide">Highways &amp; Countryside</h3>
              <p className="text-xs sm:text-sm text-slate-400 leading-relaxed">
                Cruise high-speed four-lane expressways (inspired by NH-37), wide open countryside stretches, asphalt
                corridors, and riverside bridges connecting the territory.
              </p>
            </div>

            <div className="p-6 rounded-2xl bg-[#0F1420]/70 border border-white/[0.08] hover:border-amber-500/30 transition-colors space-y-3">
              <div className="w-10 h-10 rounded-xl bg-amber-500/10 border border-amber-500/20 flex items-center justify-center text-amber-400">
                <Trees className="w-5 h-5" />
              </div>
              <h3 className="text-lg font-semibold text-white tracking-wide">Forests &amp; Natural Landscapes</h3>
              <p className="text-xs sm:text-sm text-slate-400 leading-relaxed">
                Drive through lush tea garden estates, dense pine and broadleaf woodland corridors, riverside embankments,
                and rugged natural hillsides.
              </p>
            </div>

            <div className="p-6 rounded-2xl bg-[#0F1420]/70 border border-white/[0.08] hover:border-amber-500/30 transition-colors space-y-3">
              <div className="w-10 h-10 rounded-xl bg-amber-500/10 border border-amber-500/20 flex items-center justify-center text-amber-400">
                <Building2 className="w-5 h-5" />
              </div>
              <h3 className="text-lg font-semibold text-white tracking-wide">Villages &amp; Settlements</h3>
              <p className="text-xs sm:text-sm text-slate-400 leading-relaxed">
                Encounter roadside Assamese settlements, traditional timber-framed houses, shops, fuel stations, toll
                plazas, and authentic highway roadside dhabas.
              </p>
            </div>

            <div className="p-6 rounded-2xl bg-[#0F1420]/70 border border-white/[0.08] hover:border-amber-500/30 transition-colors space-y-3">
              <div className="w-10 h-10 rounded-xl bg-amber-500/10 border border-amber-500/20 flex items-center justify-center text-amber-400">
                <Shield className="w-5 h-5" />
              </div>
              <h3 className="text-lg font-semibold text-white tracking-wide">Buildings, Walls &amp; Fencing</h3>
              <p className="text-xs sm:text-sm text-slate-400 leading-relaxed">
                Detailed 3D collision colliders line the world, including boundary compound walls, highway crash barriers,
                bridge parapets, and rural perimeter fences.
              </p>
            </div>

            <div className="p-6 rounded-2xl bg-[#0F1420]/70 border border-white/[0.08] hover:border-amber-500/30 transition-colors space-y-3">
              <div className="w-10 h-10 rounded-xl bg-amber-500/10 border border-amber-500/20 flex items-center justify-center text-amber-400">
                <Car className="w-5 h-5" />
              </div>
              <h3 className="text-lg font-semibold text-white tracking-wide">Ambient Traffic Vehicles</h3>
              <p className="text-xs sm:text-sm text-slate-400 leading-relaxed">
                Share the road with autonomous ambient traffic vehicles, including regional buses, commercial utility
                trucks, and civilian passenger cars navigating roadways.
              </p>
            </div>
          </div>
        </section>

        {/* Section 2: Experience Realistic 3D Driving */}
        <section aria-labelledby="heading-realistic-driving" className="space-y-10">
          <div className="space-y-3">
            <div className="flex items-center gap-2 text-xs font-semibold tracking-widest text-amber-400 uppercase">
              <Gauge className="w-4 h-4" />
              <span>Physics &amp; Vehicle Mechanics</span>
            </div>
            <h2
              id="heading-realistic-driving"
              className="font-[family-name:var(--font-display)] text-2xl sm:text-4xl font-bold tracking-tight text-white"
            >
              Experience Realistic 3D Driving
            </h2>
            <p className="text-sm sm:text-base text-slate-300 max-w-3xl leading-relaxed">
              DrivingWorld pairs responsive handling with procedural audio synthesis and physical simulation systems,
              providing tactile feedback whether cruising high-speed asphalt or tackling off-road trails.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div className="p-7 rounded-2xl bg-[#0F1420]/70 border border-white/[0.08] space-y-4">
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-lg bg-amber-500/10 border border-amber-500/25 flex items-center justify-center text-amber-400">
                  <Car className="w-5 h-5" />
                </div>
                <h3 className="text-xl font-semibold text-white">Detailed Off-Road SUV</h3>
              </div>
              <p className="text-sm text-slate-300 leading-relaxed">
                Take the wheel of an all-terrain 4x4 off-road SUV modeled with independent four-wheel raycast suspension,
                dynamic wheel camber/spin calculation, custom paint options, working headlights, brake lights, and
                functional suspension compression.
              </p>
            </div>

            <div className="p-7 rounded-2xl bg-[#0F1420]/70 border border-white/[0.08] space-y-4">
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-lg bg-amber-500/10 border border-amber-500/25 flex items-center justify-center text-amber-400">
                  <Eye className="w-5 h-5" />
                </div>
                <h3 className="text-xl font-semibold text-white">Driver-View &amp; Third-Person Cameras</h3>
              </div>
              <p className="text-sm text-slate-300 leading-relaxed">
                Toggle seamlessly between an exterior third-person chase camera with realistic velocity smoothing and an
                intimate first-person driver cockpit view with true vehicle pitch, roll, and elevation dynamics.
              </p>
            </div>

            <div className="p-7 rounded-2xl bg-[#0F1420]/70 border border-white/[0.08] space-y-4">
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-lg bg-amber-500/10 border border-amber-500/25 flex items-center justify-center text-amber-400">
                  <Gauge className="w-5 h-5" />
                </div>
                <h3 className="text-xl font-semibold text-white">Physics-Based Driving</h3>
              </div>
              <p className="text-sm text-slate-300 leading-relaxed">
                Rigid-body Rapier physics compute tire friction, lateral grip, weight transfer under heavy braking,
                suspension rebound over elevation changes, and authentic handbrake drift angles in real time at high tick
                rates.
              </p>
            </div>

            <div className="p-7 rounded-2xl bg-[#0F1420]/70 border border-white/[0.08] space-y-4">
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-lg bg-amber-500/10 border border-amber-500/25 flex items-center justify-center text-amber-400">
                  <Sparkles className="w-5 h-5" />
                </div>
                <h3 className="text-xl font-semibold text-white">Immersive 3D Environment</h3>
              </div>
              <p className="text-sm text-slate-300 leading-relaxed">
                Three.js WebGL lighting pairs with Web Audio procedural synthesis to generate real-time engine RPM tones,
                transmission pitch shifts, tire squeal, wind turbulence, and dynamic atmospheric soundscapes without
                relying on static audio loops.
              </p>
            </div>
          </div>
        </section>

        {/* Section 3: How to Play */}
        <section aria-labelledby="heading-how-to-play" className="space-y-10">
          <div className="space-y-3">
            <div className="flex items-center gap-2 text-xs font-semibold tracking-widest text-amber-400 uppercase">
              <Gamepad2 className="w-4 h-4" />
              <span>Controls &amp; Navigation</span>
            </div>
            <h2
              id="heading-how-to-play"
              className="font-[family-name:var(--font-display)] text-2xl sm:text-4xl font-bold tracking-tight text-white"
            >
              How to Play
            </h2>
            <p className="text-sm sm:text-base text-slate-300 max-w-3xl leading-relaxed">
              DrivingWorld supports both traditional keyboard controls on desktop systems and dedicated touch HUD
              interfaces on mobile phones and tablets.
            </p>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
            {/* Desktop Keyboard Controls */}
            <div className="p-7 rounded-2xl bg-[#0F1420]/70 border border-white/[0.08] space-y-5">
              <div className="flex items-center gap-3 pb-3 border-b border-white/[0.08]">
                <Keyboard className="w-5 h-5 text-amber-400" />
                <h3 className="text-lg font-semibold text-white">Keyboard Controls (Desktop &amp; Laptop)</h3>
              </div>
              <dl className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 text-xs sm:text-sm">
                <div className="flex items-center justify-between p-2.5 rounded-lg bg-white/[0.03] border border-white/[0.04]">
                  <dt className="text-slate-400 font-medium">Accelerate / Throttle</dt>
                  <dd className="font-mono text-amber-300 font-bold">W / Up Arrow</dd>
                </div>
                <div className="flex items-center justify-between p-2.5 rounded-lg bg-white/[0.03] border border-white/[0.04]">
                  <dt className="text-slate-400 font-medium">Brake / Reverse</dt>
                  <dd className="font-mono text-amber-300 font-bold">S / Down Arrow</dd>
                </div>
                <div className="flex items-center justify-between p-2.5 rounded-lg bg-white/[0.03] border border-white/[0.04]">
                  <dt className="text-slate-400 font-medium">Steer Left</dt>
                  <dd className="font-mono text-amber-300 font-bold">A / Left Arrow</dd>
                </div>
                <div className="flex items-center justify-between p-2.5 rounded-lg bg-white/[0.03] border border-white/[0.04]">
                  <dt className="text-slate-400 font-medium">Steer Right</dt>
                  <dd className="font-mono text-amber-300 font-bold">D / Right Arrow</dd>
                </div>
                <div className="flex items-center justify-between p-2.5 rounded-lg bg-white/[0.03] border border-white/[0.04]">
                  <dt className="text-slate-400 font-medium">Handbrake</dt>
                  <dd className="font-mono text-amber-300 font-bold">Spacebar</dd>
                </div>
                <div className="flex items-center justify-between p-2.5 rounded-lg bg-white/[0.03] border border-white/[0.04]">
                  <dt className="text-slate-400 font-medium">Toggle Camera</dt>
                  <dd className="font-mono text-amber-300 font-bold">C</dd>
                </div>
                <div className="flex items-center justify-between p-2.5 rounded-lg bg-white/[0.03] border border-white/[0.04]">
                  <dt className="text-slate-400 font-medium">Reset Vehicle</dt>
                  <dd className="font-mono text-amber-300 font-bold">R</dd>
                </div>
                <div className="flex items-center justify-between p-2.5 rounded-lg bg-white/[0.03] border border-white/[0.04]">
                  <dt className="text-slate-400 font-medium">Toggle HUD Display</dt>
                  <dd className="font-mono text-amber-300 font-bold">H</dd>
                </div>
                <div className="flex items-center justify-between p-2.5 rounded-lg bg-white/[0.03] border border-white/[0.04] sm:col-span-2">
                  <dt className="text-slate-400 font-medium">Pause / In-Game Menu</dt>
                  <dd className="font-mono text-amber-300 font-bold">Esc</dd>
                </div>
              </dl>
            </div>

            {/* Mobile Touch Controls */}
            <div className="p-7 rounded-2xl bg-[#0F1420]/70 border border-white/[0.08] space-y-5">
              <div className="flex items-center gap-3 pb-3 border-b border-white/[0.08]">
                <Smartphone className="w-5 h-5 text-amber-400" />
                <h3 className="text-lg font-semibold text-white">Touch Controls (Mobile &amp; Tablet)</h3>
              </div>
              <ul className="space-y-3.5 text-xs sm:text-sm text-slate-300">
                <li className="flex items-start gap-3 p-2.5 rounded-lg bg-white/[0.03] border border-white/[0.04]">
                  <span className="font-semibold text-amber-400 shrink-0">Steering:</span>
                  <span>Left-hand analog steering wheel slider and quick-tap steer buttons.</span>
                </li>
                <li className="flex items-start gap-3 p-2.5 rounded-lg bg-white/[0.03] border border-white/[0.04]">
                  <span className="font-semibold text-amber-400 shrink-0">Pedals:</span>
                  <span>Right-hand digital gas pedal (throttle) and brake/reverse pedal.</span>
                </li>
                <li className="flex items-start gap-3 p-2.5 rounded-lg bg-white/[0.03] border border-white/[0.04]">
                  <span className="font-semibold text-amber-400 shrink-0">Handbrake:</span>
                  <span>Instant touch handbrake button for controlled sliding around sharp turns.</span>
                </li>
                <li className="flex items-start gap-3 p-2.5 rounded-lg bg-white/[0.03] border border-white/[0.04]">
                  <span className="font-semibold text-amber-400 shrink-0">Quick Actions:</span>
                  <span>Header buttons to toggle camera views, reset vehicle, and access settings.</span>
                </li>
                <li className="flex items-start gap-3 p-2.5 rounded-lg bg-white/[0.03] border border-white/[0.04]">
                  <span className="font-semibold text-amber-400 shrink-0">Orientation:</span>
                  <span>Automatic landscape mode prompt ensures optimal widescreen visibility.</span>
                </li>
              </ul>
            </div>
          </div>
        </section>

        {/* Section 4: Frequently Asked Questions */}
        <section aria-labelledby="heading-faq" className="space-y-10">
          <div className="space-y-3">
            <div className="flex items-center gap-2 text-xs font-semibold tracking-widest text-amber-400 uppercase">
              <HelpCircle className="w-4 h-4" />
              <span>Questions &amp; Answers</span>
            </div>
            <h2
              id="heading-faq"
              className="font-[family-name:var(--font-display)] text-2xl sm:text-4xl font-bold tracking-tight text-white"
            >
              Frequently Asked Questions
            </h2>
            <p className="text-sm sm:text-base text-slate-300 max-w-3xl leading-relaxed">
              Find factual answers to common questions about DrivingWorld, browser compatibility, and gameplay features.
            </p>
          </div>

          <div className="space-y-4">
            <details className="group p-6 rounded-2xl bg-[#0F1420]/70 border border-white/[0.08] open:border-amber-500/35 transition-colors">
              <summary className="font-semibold text-base sm:text-lg text-white cursor-pointer list-none flex items-center justify-between gap-4 select-none">
                <span>1. Is DrivingWorld free to play?</span>
                <span className="text-amber-400 text-xl font-mono group-open:rotate-45 transition-transform duration-200">
                  +
                </span>
              </summary>
              <p className="mt-4 text-xs sm:text-sm text-slate-300 leading-relaxed pt-3 border-t border-white/[0.06]">
                Yes. DrivingWorld is completely free to play. There are no paywalls, hidden fees, microtransactions, or
                subscriptions required to access the vehicle, physics, or open-world map.
              </p>
            </details>

            <details className="group p-6 rounded-2xl bg-[#0F1420]/70 border border-white/[0.08] open:border-amber-500/35 transition-colors">
              <summary className="font-semibold text-base sm:text-lg text-white cursor-pointer list-none flex items-center justify-between gap-4 select-none">
                <span>2. Can I play DrivingWorld in my browser?</span>
                <span className="text-amber-400 text-xl font-mono group-open:rotate-45 transition-transform duration-200">
                  +
                </span>
              </summary>
              <p className="mt-4 text-xs sm:text-sm text-slate-300 leading-relaxed pt-3 border-t border-white/[0.06]">
                Yes. DrivingWorld runs natively inside all modern web browsers supporting WebGL and WebAssembly,
                including Google Chrome, Apple Safari, Mozilla Firefox, Microsoft Edge, and Opera on both desktop and
                mobile devices.
              </p>
            </details>

            <details className="group p-6 rounded-2xl bg-[#0F1420]/70 border border-white/[0.08] open:border-amber-500/35 transition-colors">
              <summary className="font-semibold text-base sm:text-lg text-white cursor-pointer list-none flex items-center justify-between gap-4 select-none">
                <span>3. Do I need to download the game?</span>
                <span className="text-amber-400 text-xl font-mono group-open:rotate-45 transition-transform duration-200">
                  +
                </span>
              </summary>
              <p className="mt-4 text-xs sm:text-sm text-slate-300 leading-relaxed pt-3 border-t border-white/[0.06]">
                No download or installation is required. The entire simulation loads in seconds directly through your web
                browser, allowing you to start driving immediately without taking up local storage drive space.
              </p>
            </details>

            <details className="group p-6 rounded-2xl bg-[#0F1420]/70 border border-white/[0.08] open:border-amber-500/35 transition-colors">
              <summary className="font-semibold text-base sm:text-lg text-white cursor-pointer list-none flex items-center justify-between gap-4 select-none">
                <span>4. What environments can I explore?</span>
                <span className="text-amber-400 text-xl font-mono group-open:rotate-45 transition-transform duration-200">
                  +
                </span>
              </summary>
              <p className="mt-4 text-xs sm:text-sm text-slate-300 leading-relaxed pt-3 border-t border-white/[0.06]">
                You can explore an expansive 6.4 km × 6.4 km environment inspired by Northeast India, featuring winding
                mountain ghats, expansive four-lane expressways, river bridges, tea plantation estates, rural settlements,
                and open countryside roads with ambient traffic.
              </p>
            </details>

            <details className="group p-6 rounded-2xl bg-[#0F1420]/70 border border-white/[0.08] open:border-amber-500/35 transition-colors">
              <summary className="font-semibold text-base sm:text-lg text-white cursor-pointer list-none flex items-center justify-between gap-4 select-none">
                <span>5. Can I change the camera perspective?</span>
                <span className="text-amber-400 text-xl font-mono group-open:rotate-45 transition-transform duration-200">
                  +
                </span>
              </summary>
              <p className="mt-4 text-xs sm:text-sm text-slate-300 leading-relaxed pt-3 border-t border-white/[0.06]">
                Yes. You can switch between an external third-person chase camera and a first-person driver cockpit view at
                any time by pressing the <strong>C</strong> key on desktop or tapping the camera icon on mobile.
              </p>
            </details>
          </div>
        </section>

        {/* Footer & Return to Simulator */}
        <footer className="pt-10 border-t border-white/[0.08] flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-slate-400">
          <p>© {new Date().getFullYear()} DrivingWorld. All rights reserved. Free 3D browser driving simulator.</p>
          <a
            href="#simulator-viewport"
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-amber-500/10 hover:bg-amber-500/20 text-amber-400 font-semibold tracking-wider uppercase transition-colors"
          >
            <ArrowUp className="w-3.5 h-3.5" />
            <span>Play Simulator (Top)</span>
          </a>
        </footer>
      </div>
    </article>
  );
}
