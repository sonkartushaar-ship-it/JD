import React, { useState, useEffect, useRef, useCallback } from 'react';
import Sprite from './Sprite';

export type DogState = 'idle' | 'run' | 'jump' | 'sit' | 'bark';

const SCROLL_SPEEDS: Record<DogState, number> = {
  idle: 0,
  run:  10,
  jump: 4,
  sit:  0,
  bark: 0,
};

export default function DogScene() {
  const [dogState, setDogState]   = useState<DogState>('idle');
  const [animKey, setAnimKey]     = useState(0);
  const [facingLeft, setFacingLeft] = useState(false);

  const [bgPos, setBgPos] = useState({ sky: 0, hills: 0, ground: 0 });
  const requestRef  = useRef<number>();
  const lastTimeRef = useRef<number>(performance.now());
  const containerRef = useRef<HTMLDivElement>(null);

  // Track which movement keys are held so releasing returns to idle
  const heldKeys = useRef<Set<string>>(new Set());
  const dogStateRef = useRef<DogState>('idle');
  dogStateRef.current = dogState;

  const handleStateChange = useCallback((s: DogState, left?: boolean) => {
    if (left !== undefined) setFacingLeft(left);
    setDogState(s);
    setAnimKey(k => k + 1);
  }, []);

  // Auto-focus the container on mount so keyboard events fire immediately
  useEffect(() => {
    containerRef.current?.focus();
  }, []);

  // Keyboard controls — attached to the container div, not window,
  // so they work reliably inside the Replit iframe preview.
  const onKeyDown = useCallback((e: React.KeyboardEvent) => {
    if (e.code === 'Space' || e.code === 'Tab') e.preventDefault();
    // Ignore key-repeat events — browser fires keydown repeatedly while held,
    // which would restart the animation on every repeat tick.
    if (heldKeys.current.has(e.code)) return;
    heldKeys.current.add(e.code);

    switch (e.code) {
      case 'KeyA': handleStateChange('run', true);  break;
      case 'KeyD': handleStateChange('run', false); break;
      case 'KeyW': handleStateChange('idle');        break;
      case 'KeyS': handleStateChange('sit');         break;
      case 'Space':
        if (dogStateRef.current !== 'jump') handleStateChange('jump');
        break;
      case 'Tab':  handleStateChange('bark');        break;
    }
  }, [handleStateChange]);

  const onKeyUp = useCallback((e: React.KeyboardEvent) => {
    heldKeys.current.delete(e.code);
    if (e.code === 'KeyA' || e.code === 'KeyD') {
      const aHeld = heldKeys.current.has('KeyA');
      const dHeld = heldKeys.current.has('KeyD');
      if (!aHeld && !dHeld && dogStateRef.current === 'run') {
        handleStateChange('idle');
      } else if (aHeld) {
        handleStateChange('run', true);
      } else if (dHeld) {
        handleStateChange('run', false);
      }
    }
  }, [handleStateChange]);

  // Background parallax scroll
  useEffect(() => {
    const loop = (time: number) => {
      const delta = (time - lastTimeRef.current) / 16.66;
      lastTimeRef.current = time;

      const speed = SCROLL_SPEEDS[dogStateRef.current] || 0;

      if (speed > 0) {
        setBgPos(prev => ({
          sky:    prev.sky    - speed * 0.1  * delta,
          hills:  prev.hills  - speed * 0.3  * delta,
          ground: prev.ground - speed * 1.0  * delta,
        }));
      }

      requestRef.current = requestAnimationFrame(loop);
    };

    lastTimeRef.current = performance.now();
    requestRef.current = requestAnimationFrame(loop);
    return () => {
      if (requestRef.current) cancelAnimationFrame(requestRef.current);
    };
  }, []);

  // Jump auto-returns to idle via onComplete callback from Sprite
  const handleAnimComplete = useCallback(() => {
    if (dogStateRef.current === 'jump') {
      setDogState('idle');
      setAnimKey(k => k + 1);
    }
  }, []);

  return (
    <div
      ref={containerRef}
      tabIndex={0}
      onKeyDown={onKeyDown}
      onKeyUp={onKeyUp}
      className="relative w-full h-full overflow-hidden bg-gradient-to-b from-[#f4f1ea] via-[#e6dbce] to-[#c5d1d6] select-none outline-none"
    >
      {/* Noise Texture Overlay */}
      <div
        className="absolute inset-0 z-50 pointer-events-none opacity-5 mix-blend-multiply"
        style={{
          backgroundImage: 'url("data:image/svg+xml,%3Csvg viewBox=%220 0 200 200%22 xmlns=%22http://www.w3.org/2000/svg%22%3E%3Cfilter id=%22noiseFilter%22%3E%3CfeTurbulence type=%22fractalNoise%22 baseFrequency=%220.85%22 numOctaves=%223%22 stitchTiles=%22stitch%22/%3E%3C/filter%3E%3Crect width=%22100%25%22 height=%22100%25%22 filter=%22url(%23noiseFilter)%22/%3E%3C/svg%3E")',
        }}
      />

      {/* Vignette Overlay */}
      <div
        className="absolute inset-0 z-40 pointer-events-none"
        style={{ background: 'radial-gradient(circle at center, transparent 40%, rgba(80, 60, 40, 0.15) 120%)' }}
      />

      {/* Sky Parallax Layer */}
      <div
        className="absolute top-[10%] left-0 w-[4000px] h-48 flex items-center z-0 will-change-transform"
        style={{ transform: `translateX(${bgPos.sky % 2000}px)` }}
      >
        {[0, 1].map(i => (
          <div key={i} className="flex-none flex items-center w-[2000px]">
            <div className="relative w-64 h-20 ml-[200px] animate-float">
              <div className="absolute bottom-0 left-8 w-48 h-16 bg-[#fcfbfa] rounded-full shadow-[inset_-4px_-6px_12px_rgba(200,190,180,0.4)]"></div>
              <div className="absolute bottom-6 left-16 w-24 h-24 bg-[#fcfbfa] rounded-full shadow-[inset_-4px_-6px_12px_rgba(200,190,180,0.4)]"></div>
              <div className="absolute bottom-4 left-32 w-20 h-20 bg-[#fcfbfa] rounded-full shadow-[inset_-4px_-6px_12px_rgba(200,190,180,0.4)]"></div>
            </div>
            <div className="relative w-56 h-16 ml-[600px] animate-float-delayed">
              <div className="absolute bottom-0 left-4 w-40 h-12 bg-[#fcfbfa] rounded-full shadow-[inset_-4px_-6px_12px_rgba(200,190,180,0.4)]"></div>
              <div className="absolute bottom-4 left-12 w-20 h-20 bg-[#fcfbfa] rounded-full shadow-[inset_-4px_-6px_12px_rgba(200,190,180,0.4)]"></div>
            </div>
            <div className="relative w-72 h-24 ml-[400px] animate-float">
              <div className="absolute bottom-0 left-10 w-56 h-16 bg-[#fcfbfa] rounded-full shadow-[inset_-4px_-6px_12px_rgba(200,190,180,0.4)]"></div>
              <div className="absolute bottom-8 left-20 w-24 h-24 bg-[#fcfbfa] rounded-full shadow-[inset_-4px_-6px_12px_rgba(200,190,180,0.4)]"></div>
            </div>
          </div>
        ))}
      </div>

      {/* Hills Parallax Layer */}
      <div
        className="absolute bottom-[20%] left-0 w-[6000px] h-80 z-10 will-change-transform"
        style={{ transform: `translateX(${bgPos.hills % 3000}px)` }}
      >
        {[0, 1].map(i => (
          <div key={i} className="absolute top-0 bottom-0 w-[3000px]" style={{ left: `${i * 3000}px` }}>
            <div className="absolute bottom-[-100px] left-[0px] w-[1000px] h-[350px] bg-[#9ba885] rounded-[100%] shadow-[inset_0_20px_30px_rgba(255,255,255,0.15)]"></div>
            <div className="absolute bottom-[-80px] left-[700px] w-[800px] h-[280px] bg-[#bcae91] rounded-[100%] shadow-[inset_0_15px_25px_rgba(255,255,255,0.15)]"></div>
            <div className="absolute bottom-[-150px] left-[1400px] w-[1200px] h-[400px] bg-[#899671] rounded-[100%] shadow-[inset_0_25px_35px_rgba(255,255,255,0.15)]"></div>
            <div className="absolute bottom-[-120px] left-[2300px] w-[900px] h-[320px] bg-[#a8b394] rounded-[100%] shadow-[inset_0_18px_28px_rgba(255,255,255,0.15)]"></div>
          </div>
        ))}
      </div>

      {/* Ground Parallax Layer — raised 10px above original so grass overlaps dog feet */}
      <div className="absolute left-0 right-0 h-[22%] z-20 overflow-hidden bg-[#6b7558] border-t-[12px] border-[#555f44] shadow-[inset_0_20px_30px_rgba(0,0,0,0.1)]" style={{ bottom: '10px' }}>
        <div
          className="absolute inset-0 will-change-transform"
          style={{
            backgroundPositionX: `${bgPos.ground}px`,
            backgroundImage: 'radial-gradient(circle at 10px 10px, #555f44 3px, transparent 4px), radial-gradient(circle at 40px 30px, #7c8868 4px, transparent 5px)',
            backgroundSize: '100px 60px',
          }}
        />
        <div className="absolute bottom-0 left-0 right-0 h-10 bg-gradient-to-t from-black/20 to-transparent pointer-events-none"></div>
      </div>

      {/* Dog Shadow */}
      <div
        className="absolute left-[25%] w-32 h-6 bg-black/20 rounded-[100%] blur-[4px] z-25 transition-all duration-300 origin-center"
        style={{
          bottom: 'calc(22% - 12px)',
          transform: `translateX(-50%) ${dogState === 'jump' ? 'scale(0.5) translateY(20px)' : 'scale(1) translateY(0)'}`,
          opacity: dogState === 'jump' ? 0.4 : 0.8,
        }}
      />

      {/* Dog Sprite */}
      <div
        className="absolute left-[25%] z-30"
        style={{
          bottom: 'calc(22% - 12px)',
          transform: `translateX(-50%) ${facingLeft ? 'scaleX(-1)' : 'scaleX(1)'}`,
        }}
      >
        <Sprite state={dogState} animKey={animKey} onComplete={handleAnimComplete} />
      </div>

      {/* Keyboard hint overlay */}
      <div className="absolute bottom-6 left-0 right-0 z-50 flex justify-center">
        <div className="flex items-end gap-6 px-6 py-3 rounded-2xl bg-black/20 backdrop-blur-sm">
          {/* WASD cluster */}
          <div className="flex flex-col items-center gap-1">
            <Key label="W" sub="stand" />
            <div className="flex gap-1">
              <Key label="A" sub="←" />
              <Key label="S" sub="sit" />
              <Key label="D" sub="→" />
            </div>
          </div>
          <div className="w-px h-10 bg-white/20" />
          {/* Space */}
          <div className="flex flex-col items-center gap-1">
            <Key label="SPACE" wide sub="jump" active={dogState === 'jump'} />
          </div>
          <div className="w-px h-10 bg-white/20" />
          {/* Tab */}
          <div className="flex flex-col items-center gap-1">
            <Key label="TAB" sub="bark" active={dogState === 'bark'} />
          </div>
        </div>
      </div>
    </div>
  );
}

function Key({ label, sub, wide, active }: { label: string; sub: string; wide?: boolean; active?: boolean }) {
  return (
    <div className="flex flex-col items-center gap-0.5">
      <div
        className={`
          flex items-center justify-center rounded-lg font-bold text-xs tracking-wide
          border border-white/30 transition-all
          ${wide ? 'w-20 h-7' : 'w-8 h-8'}
          ${active
            ? 'bg-white/40 text-white shadow-none translate-y-[2px]'
            : 'bg-white/20 text-white/80 shadow-[0_3px_0_rgba(0,0,0,0.3)]'}
        `}
      >
        {label}
      </div>
      <span className="text-white/50 text-[9px] uppercase tracking-widest">{sub}</span>
    </div>
  );
}
