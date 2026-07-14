import React, { useState, useEffect, useRef, useCallback } from 'react';
import Sprite from './Sprite';

// ── Claymation room set dressing ──────────────────────────────────────────────
import roomBg from '@assets/Gemini_Generated_Image_gwsjkfgwsjkfgwsj_1783991195343.png';
import sofa1 from '@assets/generated_images/sofa_1_pristine.png';
import sofaNewspaper from '@assets/generated_images/sofa_b1_newspaper.png';
import sofaSlipping from '@assets/generated_images/sofa_b2_slipping.png';
import sofa2 from '@assets/generated_images/sofa_2_worn.png';
import sofaPapersOnFloor from '@assets/generated_images/sofa_b4_papersonfloor.png';
import sofaPillowFallen from '@assets/generated_images/sofa_b5_pillowfallen.png';
import sofa3 from '@assets/generated_images/sofa_3_dishevelled.png';
import tableImg from '@assets/generated_images/table_clay.png';
import vaseIntact from '@assets/generated_images/vase_1_intact.png';
import vaseFalling from '@assets/generated_images/vase_2_falling.png';
import vaseBroken from '@assets/generated_images/vase_3_broken.png';

// Progressive sofa mess states — newspaper slides off, paw prints appear,
// a pillow eventually falls to the floor, ending fully dishevelled.
const SOFA_IMAGES = [
  sofa1, sofaNewspaper, sofaSlipping, sofa2, sofaPapersOnFloor, sofaPillowFallen, sofa3,
];
type VaseStage = 'intact' | 'falling' | 'broken';

export type DogState = 'idle' | 'run' | 'jump' | 'sit' | 'bark';

// ── Physics constants ─────────────────────────────────────────────────────────
const FLOOR_H     = 90;   // px from viewport bottom → floor surface
const GRAVITY     = 0.45; // px / frame²
const JUMP_VY     = 17;   // px / frame initial upward velocity
const RUN_PX_FPS  = 5;    // px / frame at 60 fps
const EDGE_TOL    = 25;   // px tolerance beyond platform edge for landing

// ── Platforms ─────────────────────────────────────────────────────────────────
// x1/x2 in % of scene width; surfaceY in px above floor surface
// Table prop: rendered at a fixed height with auto width (same approach as
// the sofa below), so its on-screen size never gets squashed by object-fit
// letterboxing when the container is narrower than the 1280px reference —
// that squashing was the cause of the dog "floating" above the tabletop:
// the physics surfaceY assumed the full 252px box height, but the image's
// visible top was actually rendered much lower once width-constrained.
const TABLE_H = 190; // display height of the table prop, px
const TABLE_ASPECT = 736 / 592; // table_clay.png natural aspect ratio
const TABLE_X1 = 57; // % of scene width — left edge
const TABLE_W_PCT = (TABLE_H * TABLE_ASPECT) / 1280 * 100; // width at the 1280px reference

const PLATFORMS = [
  { id: 'floor',      x1: 0,  x2: 100, surfaceY: 0   },
  { id: 'sofa',       x1: 5,  x2: 36,  surfaceY: 108 }, // seat cushions
  { id: 'sofa-back',  x1: 8,  x2: 33,  surfaceY: 220 }, // backrest — climb up top
  { id: 'table',      x1: TABLE_X1, x2: TABLE_X1 + TABLE_W_PCT, surfaceY: TABLE_H - 2 },
] as const;

const SOFA_H = 240; // display height of the sofa prop, px (feet-to-top-of-back)
const TABLE_CENTER_PCT = TABLE_X1 + TABLE_W_PCT / 2; // % of scene width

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
  sofaWear:   number;   // 0-2, how dishevelled the sofa prop looks
  vaseStage:  VaseStage; // table vase: intact → falling → broken
  sofaRunMs:  number;   // accumulated ms of running on the sofa (wears it down over time)
}

export default function DogScene() {
  const containerRef = useRef<HTMLDivElement>(null);

  const phys = useRef<Phys>({
    x: 22, y: 0, vy: 0,
    isAirborne: false,
    anim: 'idle', animKey: 0, facing: false, jumpFrame: 0,
    sofaWear: 0, vaseStage: 'intact', sofaRunMs: 0,
  });

  const heldKeys = useRef(new Set<string>());
  const landTimeoutRef = useRef<number | null>(null);
  const vaseTimeoutRef = useRef<number | null>(null);

  // React state updated each rAF tick — drives actual rendering
  const [snap, setSnap] = useState({
    x: 22, y: 0,
    anim: 'idle' as DogState,
    animKey: 0,
    facing: false,
    jumpFrame: 0,
    sofaWear: 0,
    vaseStage: 'intact' as VaseStage,
  });

  // Auto-focus so keyboard works immediately
  useEffect(() => { containerRef.current?.focus(); }, []);

  // Drives the vase's actual fall: mount tipped over on the table, then flip
  // this flag on the next frame so the CSS transition animates it down.
  const [vaseDropped, setVaseDropped] = useState(false);
  useEffect(() => {
    if (snap.vaseStage !== 'falling') return;
    setVaseDropped(false);
    const raf = requestAnimationFrame(() => setVaseDropped(true));
    return () => cancelAnimationFrame(raf);
  }, [snap.vaseStage]);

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

    // Jumping onto the sofa rumples it up a little more each time (capped).
    const bumpSofaWear = () => {
      const p = phys.current;
      if (p.sofaWear < SOFA_IMAGES.length - 1) p.sofaWear++;
    };

    // Landing on the table knocks the vase off — it topples, then shatters.
    const breakVase = () => {
      const p = phys.current;
      if (p.vaseStage !== 'intact') return;
      p.vaseStage = 'falling';
      if (vaseTimeoutRef.current) clearTimeout(vaseTimeoutRef.current);
      vaseTimeoutRef.current = window.setTimeout(() => {
        phys.current.vaseStage = 'broken';
        setSnap(s => ({ ...s, vaseStage: 'broken' }));
      }, 450);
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
              if (pl.id === 'sofa' || pl.id === 'sofa-back') bumpSofaWear();
              if (pl.id === 'table') breakVase();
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
        // Grounded: check if we've walked off a ledge, and which surface we're on
        const xPx = (p.x / 100) * scW;
        let onSurface = false;
        let currentPlatformId: string | null = null;
        for (const pl of PLATFORMS) {
          const px1 = (pl.x1 / 100) * scW - EDGE_TOL;
          const px2 = (pl.x2 / 100) * scW + EDGE_TOL;
          if (xPx >= px1 && xPx <= px2 && Math.abs(p.y - pl.surfaceY) < 4) {
            onSurface = true;
            currentPlatformId = pl.id;
            break;
          }
        }
        if (!onSurface) {
          p.isAirborne = true;
          // vy = 0 → gravity takes over immediately
        }

        // Running back and forth on the sofa gradually wears it down too,
        // not just jumping on it.
        if (p.anim === 'run' && (currentPlatformId === 'sofa' || currentPlatformId === 'sofa-back')) {
          p.sofaRunMs += dt * 16.66;
          if (p.sofaRunMs > 1500) {
            p.sofaRunMs = 0;
            bumpSofaWear();
          }
        } else {
          p.sofaRunMs = 0;
        }
      }

      // Vase break-on-collision: the vase sits on the table, so this only
      // fires once the dog's body actually overlaps its footprint up there
      // (running into it or jumping through it), not just landing exactly.
      if (p.vaseStage === 'intact') {
        const xPx      = (p.x / 100) * scW;
        const vaseXPx  = (TABLE_CENTER_PCT / 100) * scW;
        const vaseHalfW = 45;
        const dogHalfW  = 65;
        const vaseYBottom = TABLE_H - 2, vaseYTop = (TABLE_H - 2) + 95;
        const dogYBottom  = p.y, dogYTop = p.y + 210;
        if (Math.abs(xPx - vaseXPx) < vaseHalfW + dogHalfW && dogYTop > vaseYBottom && dogYBottom < vaseYTop) {
          breakVase();
        }
      }

      setSnap({
        x: p.x, y: p.y, anim: p.anim, animKey: p.animKey, facing: p.facing,
        jumpFrame: p.jumpFrame, sofaWear: p.sofaWear, vaseStage: p.vaseStage,
      });
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(rafId);
      if (landTimeoutRef.current) clearTimeout(landTimeoutRef.current);
      if (vaseTimeoutRef.current) clearTimeout(vaseTimeoutRef.current);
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

      {/* ══ BACKGROUND — claymation room set, matching the reference art ═══════ */}
      <div
        className="absolute inset-0"
        style={{
          backgroundImage: `url(${roomBg})`,
          backgroundSize: 'cover',
          backgroundPosition: 'center bottom',
          backgroundRepeat: 'no-repeat',
        }}
      />

      {/* ══ SOFA (claymation prop — gets more dishevelled the more the dog
          jumps or runs on it; seat cushions and backrest are both climbable) ═ */}
      <img
        src={SOFA_IMAGES[snap.sofaWear]}
        alt=""
        draggable={false}
        className="absolute"
        style={{
          left: '5%', height: SOFA_H, width: 'auto',
          bottom: FLOOR_H,
          objectFit: 'contain', objectPosition: 'bottom left',
          pointerEvents: 'none', userSelect: 'none',
        }}
      />

      {/* ══ TABLE + VASE (claymation props — the vase topples and shatters
          the moment the dog's body touches it up on the table) ═══════════════ */}
      <img
        src={tableImg}
        alt=""
        draggable={false}
        className="absolute"
        style={{
          left: `${TABLE_X1}%`, height: TABLE_H, width: 'auto',
          bottom: FLOOR_H,
          objectFit: 'contain', objectPosition: 'bottom left',
          pointerEvents: 'none', userSelect: 'none',
        }}
      />
      {snap.vaseStage === 'intact' && (
        <img
          src={vaseIntact} alt="" draggable={false}
          style={{
            position: 'absolute',
            left: `${TABLE_CENTER_PCT}%`, height: 100, width: 'auto',
            bottom: FLOOR_H + (TABLE_H - 2),
            transform: 'translateX(-50%)',
            pointerEvents: 'none', userSelect: 'none',
          }}
        />
      )}
      {snap.vaseStage === 'falling' && (
        <img
          src={vaseFalling} alt="" draggable={false}
          style={{
            position: 'absolute',
            left: `${TABLE_CENTER_PCT}%`, height: 95, width: 'auto',
            bottom: vaseDropped ? FLOOR_H : FLOOR_H + (TABLE_H - 2),
            transition: 'bottom 0.45s cubic-bezier(0.5,0,1,1), transform 0.45s ease-in',
            transform: vaseDropped ? 'translateX(-50%) rotate(85deg)' : 'translateX(-50%) rotate(15deg)',
            pointerEvents: 'none', userSelect: 'none',
          }}
        />
      )}
      {snap.vaseStage === 'broken' && (
        <img
          src={vaseBroken} alt="" draggable={false}
          style={{
            position: 'absolute',
            left: `${TABLE_CENTER_PCT}%`, height: 65, width: 'auto',
            bottom: FLOOR_H,
            transform: 'translateX(-50%)',
            pointerEvents: 'none', userSelect: 'none',
          }}
        />
      )}

      {/* ══ DOG SHADOW ════════════════════════════════════════════════════════ */}
      <div style={{
        position: 'absolute',
        left: `${snap.x}%`,
        bottom: `${FLOOR_H + shadowY + 2}px`,
        transform: `translateX(-50%) scaleX(${shadowScale})`,
        width: 130, height: 14,
        background: 'rgba(0,0,0,0.22)',
        borderRadius: '50%',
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
