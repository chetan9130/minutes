"use client";

import Link from "next/link";
import Image from "next/image";
import { Sparkles, Terminal, Cpu, ShieldCheck, Zap, ArrowLeft } from "lucide-react";

interface AuthLayoutProps {
  children: React.ReactNode;
}

export const AuthLayout = ({ children }: AuthLayoutProps) => {
  return (
    <div className="min-h-screen w-full bg-[#070709] text-[#e5e2e3] font-body-md flex flex-col justify-between relative overflow-hidden select-none">
      {/* Background Gradients & Grid */}
      <div className="absolute inset-0 bg-[radial-gradient(ellipse_80%_80%_at_50%_-20%,rgba(255,215,0,0.08),rgba(255,255,255,0))]" />
      <div className="absolute inset-0 bg-[linear-gradient(to_right,#1f1f23_1px,transparent_1px),linear-gradient(to_bottom,#1f1f23_1px,transparent_1px)] bg-[size:4rem_4rem] [mask-image:radial-gradient(ellipse_60%_50%_at_50%_0%,#000_70%,transparent_100%)] opacity-25" />
      <div className="absolute -top-40 -left-40 w-96 h-96 bg-[#ffd700]/10 rounded-full blur-3xl pointer-events-none" />
      <div className="absolute -bottom-40 -right-40 w-96 h-96 bg-[#0094F7]/10 rounded-full blur-3xl pointer-events-none" />

      {/* Top Navbar */}
      <header className="w-full h-16 px-6 sm:px-12 flex items-center justify-between border-b border-surface-bright/40 backdrop-blur-md z-20">
        <Link href="/" className="flex items-center gap-3 group">
          <div className="relative flex items-center justify-center size-9 rounded-lg bg-surface-container border border-surface-bright group-hover:border-primary-container/60 transition-colors shadow-lg">
            <Image src="/logo.svg" alt="Minutes Logo" width={22} height={22} className="brightness-125" />
          </div>
          <div className="flex flex-col">
            <span className="font-headline-md text-base font-bold tracking-tight text-primary flex items-center gap-1.5">
              Minutes <span className="text-[10px] font-mono font-medium px-1.5 py-0.2 bg-primary-container/20 text-[#ffd700] rounded border border-primary-container/40">IDE</span>
            </span>
            <span className="text-[10px] text-secondary font-mono tracking-wider">AUTONOMOUS VIRTUAL WORKSPACE</span>
          </div>
        </Link>

        <Link
          href="/"
          className="flex items-center gap-1.5 text-xs text-secondary hover:text-primary transition-colors font-mono py-1 px-2.5 rounded border border-transparent hover:border-surface-bright"
        >
          <ArrowLeft className="size-3.5" />
          <span>Back to Explore</span>
        </Link>
      </header>

      {/* Main Content Area */}
      <main className="flex-1 flex items-center justify-center px-4 sm:px-8 py-10 z-10">
        <div className="w-full max-w-5xl grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
          
          {/* Left Hero / Brand Showcase (Hidden on Mobile) */}
          <div className="hidden lg:flex lg:col-span-6 flex-col justify-center space-y-6 pr-6">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-surface-container border border-surface-bright text-xs font-mono text-[#ffd700] w-fit shadow-inner">
              <Sparkles className="size-3.5 text-[#ffd700] animate-pulse" />
              <span>Next-Gen Agentic Code Environment</span>
            </div>

            <div className="space-y-3">
              <h1 className="text-3xl sm:text-4xl font-extrabold tracking-tight text-on-surface font-headline-lg leading-tight">
                Build Faster with <span className="text-transparent bg-clip-text bg-gradient-to-r from-[#ffd700] via-[#ffe16d] to-[#0094f7]">Autonomous AI</span>
              </h1>
              <p className="text-secondary font-body-md text-sm leading-relaxed max-w-md">
                Experience full-stack project synthesis, in-browser previews, Android compilation, and live AI pair programming in an ultra-fast tactical IDE.
              </p>
            </div>

            {/* Tactical Features List */}
            <div className="grid grid-cols-1 gap-3 pt-2">
              <div className="flex items-center gap-3 p-3 rounded-lg bg-surface-container-low/60 border border-surface-bright/50 backdrop-blur-xs">
                <div className="p-2 rounded bg-[#ffd700]/10 border border-[#ffd700]/30 text-[#ffd700]">
                  <Terminal className="size-4" />
                </div>
                <div>
                  <h4 className="text-xs font-semibold text-on-surface font-mono">Agentic Execution Engine</h4>
                  <p className="text-[11px] text-secondary">Autonomous multi-step tool calls, terminal diagnostics, and diff generation.</p>
                </div>
              </div>

              <div className="flex items-center gap-3 p-3 rounded-lg bg-surface-container-low/60 border border-surface-bright/50 backdrop-blur-xs">
                <div className="p-2 rounded bg-[#0094f7]/10 border border-[#0094f7]/30 text-[#0094f7]">
                  <Cpu className="size-4" />
                </div>
                <div>
                  <h4 className="text-xs font-semibold text-on-surface font-mono">In-Browser Android & Web Emulators</h4>
                  <p className="text-[11px] text-secondary">Instant reactive live reload with live device previews.</p>
                </div>
              </div>

              <div className="flex items-center gap-3 p-3 rounded-lg bg-surface-container-low/60 border border-surface-bright/50 backdrop-blur-xs">
                <div className="p-2 rounded bg-[#3DDC84]/10 border border-[#3DDC84]/30 text-[#3DDC84]">
                  <Zap className="size-4" />
                </div>
                <div>
                  <h4 className="text-xs font-semibold text-on-surface font-mono">Real-Time Cloud Synchronization</h4>
                  <p className="text-[11px] text-secondary">Convex reactive database with instant GitHub bi-directional export.</p>
                </div>
              </div>
            </div>

            {/* Status Indicator */}
            <div className="flex items-center gap-2 text-[11px] font-mono text-secondary pt-2">
              <span className="size-2 rounded-full bg-emerald-400 animate-ping" />
              <span>MINUTES_NODE // OPERATIONAL 99.9% UPTIME</span>
            </div>
          </div>

          {/* Right Column: Auth Container */}
          <div className="lg:col-span-6 flex flex-col items-center justify-center w-full">
            <div className="w-full max-w-md flex flex-col items-center">
              {children}
            </div>
          </div>

        </div>
      </main>

      {/* Footer */}
      <footer className="w-full py-4 px-6 sm:px-12 flex flex-col sm:flex-row items-center justify-between gap-2 border-t border-surface-bright/30 text-[11px] text-secondary font-mono z-20">
        <div>&copy; {new Date().getFullYear()} Minutes IDE. All tactical systems active.</div>
        <div className="flex items-center gap-4">
          <Link href="/" className="hover:text-primary transition-colors">Explore</Link>
          <span>&bull;</span>
          <a href="https://github.com/chetan9130/minutes" target="_blank" rel="noopener noreferrer" className="hover:text-primary transition-colors">GitHub</a>
        </div>
      </footer>
    </div>
  );
};
