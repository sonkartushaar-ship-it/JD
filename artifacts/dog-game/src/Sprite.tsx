import React from 'react';
import dogIdleUrl from '@assets/dog_idle_1783968832656.png';
import dogWalkUrl from '@assets/dog_walk_1783968832658.png';
import dogRunUrl from '@assets/dog_run_1783968832657.png';
import dogJumpUrl from '@assets/dog_jump_1783968832657.png';
import dogSitUrl from '@assets/dog_sit_1783968832658.png';
import dogBarkUrl from '@assets/dog_bark_1783968832656.png';
import type { DogState } from './DogScene';

// All sprite sheets are 1024×1024px square.
// Display scale: 0.28 → full sheet renders at 287×287px.
// Dog content sits roughly between y=130 and y=720 in the original 1024px.
// At scale 0.28:  dog top ≈ 36px,  dog feet ≈ 202px  →  clip height = 166px.
//
// Animation: scroll background-position-x from 0 → -(frames × frameDispW).
// Because image is square (1024×1024), all totals ≈ 287px regardless of frame count.
// We use CSS custom property --anim-end so one keyframe covers every sprite.

const SCALE   = 0.28;
const DOG_TOP = Math.round(130 * SCALE);  // 36px  – offset to skip empty top
const DOG_H   = Math.round((720 - 130) * SCALE); // 165px – clip height

interface SpriteConfig {
  url: string;
  frames: number;
  loop: boolean;
  duration: number;
}

const SPRITES: Record<DogState, SpriteConfig> = {
  idle: { url: dogIdleUrl, frames: 4, loop: true,  duration: 0.9  },
  walk: { url: dogWalkUrl, frames: 6, loop: true,  duration: 0.55 },
  run:  { url: dogRunUrl,  frames: 6, loop: true,  duration: 0.35 },
  jump: { url: dogJumpUrl, frames: 5, loop: false, duration: 0.55 },
  sit:  { url: dogSitUrl,  frames: 4, loop: false, duration: 0.5  },
  bark: { url: dogBarkUrl, frames: 4, loop: true,  duration: 0.45 },
};

export default function Sprite({ state, animKey }: { state: DogState; animKey: number }) {
  const cfg = SPRITES[state];

  // Width of one displayed frame (all equal slices of the square sheet)
  const frameDispW = Math.round((1024 / cfg.frames) * SCALE);
  // Total rendered background width = all frames side-by-side
  const totalDispW = frameDispW * cfg.frames;
  // Full scaled sheet height
  const sheetDispH = Math.round(1024 * SCALE);

  const iterCount = cfg.loop ? 'infinite' : '1';
  const fillMode  = cfg.loop ? 'none'     : 'forwards';

  return (
    // Outer: drives the jump-arc Y movement
    <div
      key={`${state}-${animKey}`}
      style={{
        position: 'relative',
        width:  `${frameDispW}px`,
        height: `${DOG_H}px`,
        overflow: 'hidden',
        // --anim-end is read by the sprite-scroll keyframe via CSS var()
        ['--anim-end' as string]: `-${totalDispW}px`,
        animation: state === 'jump'
          ? `jump-arc ${cfg.duration}s ease-in-out forwards`
          : undefined,
      }}
    >
      {/* Inner: cycles through sprite frames */}
      <div
        style={{
          width:  `${frameDispW}px`,
          height: `${DOG_H}px`,
          backgroundImage:     `url(${cfg.url})`,
          backgroundRepeat:    'no-repeat',
          backgroundSize:      `${totalDispW}px ${sheetDispH}px`,
          backgroundPositionX: '0px',
          backgroundPositionY: `-${DOG_TOP}px`,
          imageRendering:      'auto',
          animation: `sprite-scroll ${cfg.duration}s steps(${cfg.frames}, start) ${iterCount} ${fillMode}`,
        }}
      />
    </div>
  );
}
