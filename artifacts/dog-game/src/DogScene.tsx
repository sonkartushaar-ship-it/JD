import React, { useState, useEffect, useRef, useCallback } from 'react';
import Sprite from './Sprite';

export type DogState = 'idle' | 'run' | 'jump' | 'sit' | 'bark';

// ── Physics constants ─────────────────────────────────────────────────────────
const FLOOR_H     = 90;   // px from viewport bottom → floor surface
const GRAVITY     = 0.45; // px / frame²
const JUMP_VY     = 17;   // px / frame initial upward velocity
const RUN_PX_FPS  = 5;    // px / frame at 60 fps
const EDGE_TOL    = 25;   // px tolerance beyond platform edge for landing

// ── Platforms ─────────────────────────────────────────────────────────────────
// x1/x2 in % of scene width; surfaceY in px above floor surface
const PLATFORMS = [
  { id: 'floor', x1: 0,  x2: 100, surfaceY: 0   },
  { id: 'sofa',  x1: 5,  x2: 42,  surfaceY: 135 },
  { id: 'table', x1: 57, x2: 81,  surfaceY: 252 },
] as const;

// ── Combined physics + render state kept in a ref ─────────────────────────────
interface Phys {
  x:          number;   // dog centre, % of scene width
  y:          number;   // dog feet height, px above floor surface
  vy:         number;   // vertical velocity, px / frame (positive = up)
  isAirborne: boolean;
  anim:       DogState;
  animKey:    number;
  facing:     boolean;  // true = facing left
  jumpFrame:  number;   // 0-3, physics-driven jump sprite frame
}

export default function DogScene() {
  const containerRef = useRef<HTMLDivElement>(null);

  const phys = useRef<Phys>({
    x: 22, y: 0, vy: 0,
    isAirborne: false,
    anim: 'idle', animKey: 0, facing: false, jumpFrame: 0,
  });

  const heldKeys = useRef(new Set<string>());
  const landTimeoutRef = useRef<number | null>(null);

  // React state updated each rAF tick — drives actual rendering
  const [snap, setSnap] = useState({
    x: 22, y: 0,
    anim: 'idle' as DogState,
    animKey: 0,
    facing: false,
    jumpFrame: 0,
  });

  // Auto-focus so keyboard works immediately
  useEffect(() => { containerRef.current?.focus(); }, []);

  // Change animation without resetting if already in that state
  const setAnim = (next: DogState) => {
    const p = phys.current;
    if (p.anim !== next) { p.anim = next; p.animKey++; }
  };

  // ── Main physics + movement loop ──────────────────────────────────────────
  useEffect(() => {
    let rafId: number;
    let last = performance.now();

    // On landing, briefly show JUMP_1 (a little "touchdown" beat) before
    // settling into idle/run — mirrors the launch pose on the way down.
    const finishLanding = () => {
      const p = phys.current;
      p.jumpFrame = 0;
      if (landTimeoutRef.current) clearTimeout(landTimeoutRef.current);
      landTimeoutRef.current = window.setTimeout(() => {
        const held = heldKeys.current.has('KeyA') || heldKeys.current.has('KeyD');
        setAnim(held ? 'run' : 'idle');
      }, 100);
    };

    const tick = (now: number) => {
      const dt  = Math.min((now - last) / 16.66, 2.5);
      last = now;

      const p   = phys.current;
      const scW = containerRef.current?.clientWidth ?? 1280;

      const aHeld = heldKeys.current.has('KeyA');
      const dHeld = heldKeys.current.has('KeyD');

      // ── Horizontal movement ───────────────────────────────────────────────
      // Facing updates even mid-air so the dog can turn around while jumping;
      // only the ground-locomotion anim ('run') is gated to being grounded.
      if (dHeld && !aHeld) {
        p.x = Math.min(p.x + (RUN_PX_FPS * dt * 100) / scW, 94);
        p.facing = false;
        if (!p.isAirborne) setAnim('run');
      } else if (aHeld && !dHeld) {
        p.x = Math.max(p.x - (RUN_PX_FPS * dt * 100) / scW, 6);
        p.facing = true;
        if (!p.isAirborne) setAnim('run');
      }

      // ── Vertical physics ──────────────────────────────────────────────────
      if (p.isAirborne) {
        const prevY = p.y;
        p.vy -= GRAVITY * dt;
        p.y  += p.vy  * dt;

        // Physics-driven jump sprite: launch → rising → peak → falling (held)
        if (p.vy > 10)      p.jumpFrame = 0; // JUMP_1 — launch
        else if (p.vy > 0)  p.jumpFrame = 1; // JUMP_2 — rising, slowing
        else if (p.vy > -8) p.jumpFrame = 2; // JUMP_3 — peak / just starting to fall
        else                p.jumpFrame = 3; // JUMP_4 — dropping, held for the rest of the fall

        // Landing: only check when falling
        if (p.vy <= 0) {
          const xPx = (p.x / 100) * scW;
          let landed = false;

          // Check platforms from highest to lowest so we land on the right one
          const sorted = [...PLATFORMS].sort((a, b) => b.surfaceY - a.surfaceY);
          for (const pl of sorted) {
            const px1 = (pl.x1 / 100) * scW - EDGE_TOL;
            const px2 = (pl.x2 / 100) * scW + EDGE_TOL;
            if (xPx >= px1 && xPx <= px2 && prevY >= pl.surfaceY && p.y <= pl.surfaceY) {
              p.y = pl.surfaceY;
              p.vy = 0;
              p.isAirborne = false;
              finishLanding();
              landed = true;
              break;
            }
          }

          // Safety net: never go below floor
          if (!landed && p.y < 0) {
            p.y = 0; p.vy = 0; p.isAirborne = false;
            finishLanding();
          }
        }
      } else {
        // Grounded: check if we've walked off a ledge
        const xPx = (p.x / 100) * scW;
        let onSurface = false;
        for (const pl of PLATFORMS) {
          const px1 = (pl.x1 / 100) * scW - EDGE_TOL;
          const px2 = (pl.x2 / 100) * scW + EDGE_TOL;
          if (xPx >= px1 && xPx <= px2 && Math.abs(p.y - pl.surfaceY) < 4) {
            onSurface = true;
            break;
          }
        }
        if (!onSurface) {
          p.isAirborne = true;
          // vy = 0 → gravity takes over immediately
        }
      }

      setSnap({ x: p.x, y: p.y, anim: p.anim, animKey: p.animKey, facing: p.facing, jumpFrame: p.jumpFrame });
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(rafId);
      if (landTimeoutRef.current) clearTimeout(landTimeoutRef.current);
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // ── Keyboard handlers ─────────────────────────────────────────────────────
  const onKeyDown = useCallback((e: React.KeyboardEvent) => {
    if (e.code === 'Tab') e.preventDefault();
    if (heldKeys.current.has(e.code)) return; // ignore key-repeat
    heldKeys.current.add(e.code);
    const p = phys.current;

    if (e.code === 'KeyS' && !p.isAirborne) setAnim('sit');
    if (e.code === 'Tab'  && !p.isAirborne) setAnim('bark');
    if (e.code === 'KeyW' && !p.isAirborne) {
      p.vy = JUMP_VY; p.isAirborne = true; p.jumpFrame = 0; setAnim('jump');
    }
  }, []);

  const onKeyUp = useCallback((e: React.KeyboardEvent) => {
    heldKeys.current.delete(e.code);
    const p = phys.current;
    if ((e.code === 'KeyA' || e.code === 'KeyD') && !p.isAirborne) {
      if (!heldKeys.current.has('KeyA') && !heldKeys.current.has('KeyD')) {
        setAnim('idle');
      }
    }
  }, []);

  // Bark is a one-off — return to idle/run once it finishes its cycle.
  // (Jump's landing transition is physics-driven via finishLanding, not this.)
  const onAnimComplete = useCallback(() => {
    const p = phys.current;
    if (p.anim === 'bark') {
      const held = heldKeys.current.has('KeyA') || heldKeys.current.has('KeyD');
      p.anim = held ? 'run' : 'idle';
      p.animKey++;
      setSnap(s => ({ ...s, anim: p.anim, animKey: p.animKey }));
    }
  }, []);

  // ── Derived visual values ─────────────────────────────────────────────────
  // Shadow: project straight down to whichever platform the dog is above
  const shadowY = (() => {
    const scW = 1280; // approx — shadow is cosmetic
    const xPx = (snap.x / 100) * scW;
    let best = 0;
    for (const pl of PLATFORMS) {
      if (pl.surfaceY <= snap.y + 1) {
        const px1 = (pl.x1 / 100) * scW - EDGE_TOL;
        const px2 = (pl.x2 / 100) * scW + EDGE_TOL;
        if (xPx >= px1 && xPx <= px2 && pl.surfaceY > best) best = pl.surfaceY;
      }
    }
    return best;
  })();
  const shadowDist = snap.y - shadowY;
  const shadowScale = Math.max(0.3, 1 - shadowDist / 300);
  const shadowOpacity = Math.max(0.15, 0.6 - shadowDist / 280);

  return (
    <div
      ref={containerRef}
      tabIndex={0}
      onKeyDown={onKeyDown}
      onKeyUp={onKeyUp}
      className="relative w-full h-full overflow-hidden select-none outline-none"
    >

      {/* ══ WALL ══════════════════════════════════════════════════════════════ */}
      {/* Upper wall — warm cream */}
      <div className="absolute inset-0" style={{ background: 'linear-gradient(175deg, #f5eddc 0%, #ecdcc4 60%, #e0ccb0 100%)' }} />

      {/* Subtle wall texture dots */}
      <div className="absolute inset-0 opacity-[0.03]" style={{
        backgroundImage: 'radial-gradient(circle, #6b4c2a 1px, transparent 1px)',
        backgroundSize: '28px 28px',
      }} />

      {/* Chair rail */}
      <div className="absolute left-0 right-0" style={{
        bottom: '42%',
        height: 14,
        background: 'linear-gradient(to bottom, #e2ccaa, #c8a878)',
        boxShadow: '0 3px 8px rgba(0,0,0,0.12), inset 0 2px 4px rgba(255,255,255,0.4)',
        borderRadius: 4,
      }} />

      {/* Lower wall — slightly warmer/darker */}
      <div className="absolute left-0 right-0" style={{
        bottom: FLOOR_H,
        height: 'calc(42% - 14px)',
        background: 'linear-gradient(to bottom, #e8d5b8, #dcc8a4)',
      }} />

      {/* Baseboard trim */}
      <div className="absolute left-0 right-0" style={{
        bottom: FLOOR_H - 2,
        height: 18,
        background: 'linear-gradient(to bottom, #ecdcc8, #d4c0a0)',
        boxShadow: '0 -2px 6px rgba(0,0,0,0.08), inset 0 2px 4px rgba(255,255,255,0.5)',
        borderRadius: '0 0 2px 2px',
      }} />

      {/* Window on upper-right wall */}
      <div className="absolute" style={{
        right: '8%', bottom: '55%',
        width: 120, height: 160,
        background: 'linear-gradient(135deg, #d4ecf7, #b8ddf0, #cce8f5)',
        border: '10px solid #c8b090',
        borderRadius: 6,
        boxShadow: '4px 6px 18px rgba(0,0,0,0.15), inset 0 0 30px rgba(200,230,250,0.4)',
      }}>
        {/* Window cross */}
        <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
          <div style={{ position: 'absolute', left: '50%', top: 0, bottom: 0, width: 6, background: '#c8b090', transform: 'translateX(-50%)' }} />
          <div style={{ position: 'absolute', top: '50%', left: 0, right: 0, height: 6, background: '#c8b090', transform: 'translateY(-50%)' }} />
        </div>
        {/* Window sill */}
        <div style={{ position: 'absolute', bottom: -20, left: -16, right: -16, height: 16, background: '#c8b090', borderRadius: '0 0 6px 6px', boxShadow: '0 4px 8px rgba(0,0,0,0.15)' }} />
      </div>

      {/* Picture frame on wall */}
      <div className="absolute" style={{
        left: '46%', bottom: '62%',
        width: 70, height: 55,
        background: '#e8c89a',
        border: '7px solid #a07848',
        borderRadius: 4,
        boxShadow: '3px 4px 12px rgba(0,0,0,0.18)',
      }}>
        {/* Simple abstract painting */}
        <div style={{ position: 'absolute', top: 8, left: 6, width: 24, height: 20, background: '#9ab878', borderRadius: '50%' }} />
        <div style={{ position: 'absolute', bottom: 6, right: 6, width: 18, height: 14, background: '#c4906a', borderRadius: '40%' }} />
      </div>

      {/* ══ FLOOR ═════════════════════════════════════════════════════════════ */}
      <div className="absolute left-0 right-0" style={{
        bottom: 0, height: FLOOR_H,
        background: 'linear-gradient(to bottom, #c49060, #b07840)',
        boxShadow: 'inset 0 4px 16px rgba(0,0,0,0.18)',
      }}>
        {/* Wood plank lines */}
        {[...Array(9)].map((_, i) => (
          <div key={i} style={{
            position: 'absolute', top: 0, bottom: 0,
            left: `${i * 11.11}%`,
            width: 2,
            background: 'rgba(0,0,0,0.07)',
          }} />
        ))}
        {/* Horizontal grain */}
        {[20, 45, 70].map(y => (
          <div key={y} style={{
            position: 'absolute', left: 0, right: 0, top: y, height: 1,
            background: 'rgba(0,0,0,0.05)',
          }} />
        ))}
        {/* Top edge highlight */}
        <div style={{ position: 'absolute', top: 0, left: 0, right: 0, height: 3, background: 'rgba(255,255,255,0.15)', borderRadius: 2 }} />
      </div>

      {/* Rug */}
      <div className="absolute" style={{
        left: '22%', bottom: FLOOR_H - 8,
        width: '40%', height: 36,
        background: 'linear-gradient(90deg, #8a6e9a, #6e8aaa, #9a6e6e)',
        borderRadius: 18,
        opacity: 0.75,
        boxShadow: '0 4px 12px rgba(0,0,0,0.2)',
      }}>
        {/* Rug pattern lines */}
        {[20, 40, 60, 80].map(p => (
          <div key={p} style={{ position: 'absolute', top: 6, bottom: 6, left: `${p}%`, width: 2, background: 'rgba(255,255,255,0.2)', borderRadius: 1 }} />
        ))}
      </div>

      {/* ══ SOFA ══════════════════════════════════════════════════════════════ */}
      {/* sofa back */}
      <div className="absolute" style={{
        left: '5%', width: '37%',
        bottom: FLOOR_H + 135 + 44,
        height: 210,
        background: 'linear-gradient(160deg, #d08870 0%, #b86a50 100%)',
        borderRadius: '22px 22px 6px 6px',
        boxShadow: '4px 0 20px rgba(0,0,0,0.15), inset 0 4px 12px rgba(255,255,255,0.15)',
      }} />

      {/* sofa base */}
      <div className="absolute" style={{
        left: '5%', width: '37%',
        bottom: FLOOR_H,
        height: 135,
        background: 'linear-gradient(to bottom, #b06050, #9a5040)',
        borderRadius: '0 0 14px 14px',
        boxShadow: 'inset 0 -6px 10px rgba(0,0,0,0.18)',
      }} />

      {/* sofa cushion (the sittable surface) */}
      <div className="absolute" style={{
        left: '7.5%', width: '32%',
        bottom: FLOOR_H + 135,
        height: 44,
        background: 'linear-gradient(to bottom, #e09070, #c87858)',
        borderRadius: 18,
        boxShadow: '0 5px 14px rgba(0,0,0,0.18), inset 0 3px 8px rgba(255,255,255,0.22)',
      }}>
        {/* cushion crease lines */}
        {[33, 66].map(p => (
          <div key={p} style={{ position: 'absolute', top: 8, bottom: 8, left: `${p}%`, width: 2, background: 'rgba(0,0,0,0.08)', borderRadius: 1 }} />
        ))}
      </div>

      {/* left arm */}
      <div className="absolute" style={{
        left: '5%', width: '5%',
        bottom: FLOOR_H + 92,
        height: 110,
        background: 'linear-gradient(160deg, #ce8068, #b86050)',
        borderRadius: 22,
        boxShadow: '2px 0 10px rgba(0,0,0,0.12), inset 0 2px 6px rgba(255,255,255,0.15)',
      }} />

      {/* right arm */}
      <div className="absolute" style={{
        right: '58%', width: '5%',
        bottom: FLOOR_H + 92,
        height: 110,
        background: 'linear-gradient(160deg, #ce8068, #b86050)',
        borderRadius: 22,
        boxShadow: '-2px 0 10px rgba(0,0,0,0.12), inset 0 2px 6px rgba(255,255,255,0.15)',
      }} />

      {/* sofa legs */}
      {[8, 37].map(leftPct => (
        <div key={leftPct} className="absolute" style={{
          left: `${leftPct}%`, width: 18,
          bottom: FLOOR_H - 18,
          height: 20,
          background: '#7a4030',
          borderRadius: '0 0 6px 6px',
          boxShadow: '1px 2px 4px rgba(0,0,0,0.2)',
        }} />
      ))}

      {/* ══ TABLE ════════════════════════════════════════════════════════════ */}
      {/* table top */}
      <div className="absolute" style={{
        left: '57%', width: '24%',
        bottom: FLOOR_H + 252,
        height: 26,
        background: 'linear-gradient(to bottom, #d4a870, #b88a50)',
        borderRadius: 12,
        boxShadow: '0 8px 22px rgba(0,0,0,0.22), inset 0 2px 8px rgba(255,255,255,0.3)',
      }}>
        {/* wood grain */}
        {[25, 50, 75].map(p => (
          <div key={p} style={{ position: 'absolute', top: 4, bottom: 4, left: `${p}%`, width: 1, background: 'rgba(0,0,0,0.07)', borderRadius: 1 }} />
        ))}
      </div>

      {/* table legs — front two */}
      {['left: calc(58% + 6px)', 'right: calc(19% + 6px)'].map((side, i) => (
        <div key={i} className="absolute" style={{
          ...(i === 0 ? { left: 'calc(58% + 10px)' } : { right: 'calc(19% + 10px)' }),
          width: 16, bottom: FLOOR_H, height: 252,
          background: 'linear-gradient(to right, #c49060, #a87040)',
          borderRadius: '5px 5px 4px 4px',
          boxShadow: i === 0 ? '2px 0 6px rgba(0,0,0,0.12)' : '-2px 0 6px rgba(0,0,0,0.12)',
        }} />
      ))}

      {/* table leg back (shadow/depth illusion) */}
      <div className="absolute" style={{
        left: 'calc(59% + 30px)', width: 10,
        bottom: FLOOR_H, height: 245,
        background: '#906830',
        borderRadius: '4px 4px 3px 3px',
        opacity: 0.5,
      }} />

      {/* Plant pot on table */}
      <div className="absolute" style={{
        left: 'calc(77% - 10px)', width: 32,
        bottom: FLOOR_H + 252 + 26,
        height: 38,
        background: 'linear-gradient(to bottom, #c07850, #a06038)',
        borderRadius: '4px 4px 10px 10px',
        boxShadow: '2px 3px 8px rgba(0,0,0,0.18)',
      }}>
        <div style={{ position: 'absolute', top: 0, left: -3, right: -3, height: 6, background: '#c88060', borderRadius: 4 }} />
      </div>
      {/* Plant leaves */}
      <div className="absolute" style={{
        left: 'calc(77% - 6px)', width: 24,
        bottom: FLOOR_H + 252 + 26 + 38,
        height: 44,
        background: 'radial-gradient(ellipse at 60% 80%, #5a9a5a, #3a7a3a)',
        borderRadius: '60% 40% 20% 80% / 70% 60% 40% 30%',
        boxShadow: '2px 3px 8px rgba(0,0,0,0.15)',
      }} />
      <div className="absolute" style={{
        left: 'calc(77% + 8px)', width: 18,
        bottom: FLOOR_H + 252 + 26 + 50,
        height: 36,
        background: 'radial-gradient(ellipse at 40% 80%, #6aaa5a, #4a8a3a)',
        borderRadius: '40% 60% 80% 20% / 60% 40% 60% 40%',
      }} />

      {/* ══ DOG SHADOW ════════════════════════════════════════════════════════ */}
      <div style={{
        position: 'absolute',
        left: `${snap.x}%`,
        bottom: `${FLOOR_H + shadowY + 2}px`,
        transform: `translateX(-50%) scaleX(${shadowScale})`,
        width: 130, height: 20,
        background: 'rgba(0,0,0,0.25)',
        borderRadius: '50%',
        filter: `blur(${4 + shadowDist / 40}px)`,
        opacity: shadowOpacity,
        zIndex: 18,
        transition: 'none',
      }} />

      {/* ══ DOG ══════════════════════════════════════════════════════════════ */}
      <div style={{
        position: 'absolute',
        left: `${snap.x}%`,
        bottom: `${FLOOR_H + snap.y}px`,
        transform: `translateX(-50%) scaleX(${snap.facing ? -1 : 1})`,
        zIndex: 20,
      }}>
        <Sprite state={snap.anim} animKey={snap.animKey} jumpFrame={snap.jumpFrame} onComplete={onAnimComplete} />
      </div>

      {/* ══ KEY HINTS ════════════════════════════════════════════════════════ */}
      <div style={{
        position: 'absolute', bottom: 16, left: 0, right: 0,
        zIndex: 50,
        display: 'flex', justifyContent: 'center',
      }}>
        <div style={{
          display: 'flex', alignItems: 'flex-end', gap: 20,
          padding: '10px 20px', borderRadius: 18,
          background: 'rgba(80,50,30,0.22)',
          backdropFilter: 'blur(6px)',
        }}>
          {/* WASD */}
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 4 }}>
            <Key label="W" sub="jump" active={snap.anim === 'jump'} />
            <div style={{ display: 'flex', gap: 4 }}>
              <Key label="A" sub="←" active={snap.anim === 'run' && snap.facing} />
              <Key label="S" sub="sit" active={snap.anim === 'sit'} />
              <Key label="D" sub="→" active={snap.anim === 'run' && !snap.facing} />
            </div>
          </div>
          <div style={{ width: 1, height: 40, background: 'rgba(255,255,255,0.2)' }} />
          <Key label="TAB" sub="bark" active={snap.anim === 'bark'} />
        </div>
      </div>
    </div>
  );
}

function Key({ label, sub, wide, active }: { label: string; sub: string; wide?: boolean; active?: boolean }) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 2 }}>
      <div style={{
        display: 'flex', alignItems: 'center', justifyContent: 'center',
        width: wide ? 72 : 30, height: wide ? 26 : 30,
        background: active ? 'rgba(255,255,255,0.45)' : 'rgba(255,255,255,0.18)',
        border: '1px solid rgba(255,255,255,0.3)',
        borderRadius: 8,
        fontWeight: 700, fontSize: 11, letterSpacing: 1,
        color: active ? '#fff' : 'rgba(255,255,255,0.75)',
        boxShadow: active ? 'none' : '0 3px 0 rgba(0,0,0,0.25)',
        transform: active ? 'translateY(3px)' : 'none',
        transition: 'all 0.08s',
      }}>
        {label}
      </div>
      <span style={{ fontSize: 8, color: 'rgba(255,255,255,0.5)', textTransform: 'uppercase', letterSpacing: 1 }}>{sub}</span>
    </div>
  );
}
