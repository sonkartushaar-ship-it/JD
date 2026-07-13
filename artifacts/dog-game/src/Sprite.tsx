import React from 'react';
import dogIdleUrl from '@assets/dog_idle_1783968832656.png';
import dogWalkUrl from '@assets/dog_walk_1783968832658.png';
import dogRunUrl  from '@assets/dog_run_1783968832657.png';
import dogJumpUrl from '@assets/dog_jump_1783968832657.png';
import dogSitUrl  from '@assets/dog_sit_1783968832658.png';
import dogBarkUrl from '@assets/dog_bark_1783968832656.png';
import type { DogState } from './DogScene';

/**
 * All sheets are 1024×1024 px.
 * minY / maxY are exact alpha-channel bounds measured from the PNG:
 *   idle  372→633   walk 392→609   run  447→589
 *   jump  327→647   sit  344→664   bark 349→630
 *
 * SCALE converts original pixels to display pixels.
 * We clip the container to [minY*S, maxY*S] so the dog content
 * fills it edge-to-edge — feet at the very bottom of the container.
 * The parent in DogScene uses bottom-[22%] (= ground top), so the
 * dog's feet always land exactly on the ground.
 */
const SCALE = 0.60;

interface SpriteConfig {
  url: string;
  frames: number;
  loop: boolean;
  duration: number;
  minY: number; // first row with alpha > 30 in the original sheet
  maxY: number; // last  row with alpha > 30
}

const SPRITES: Record<DogState, SpriteConfig> = {
  idle: { url: dogIdleUrl, frames: 4, loop: true,  duration: 0.85, minY: 372, maxY: 633 },
  walk: { url: dogWalkUrl, frames: 6, loop: true,  duration: 0.55, minY: 392, maxY: 609 },
  run:  { url: dogRunUrl,  frames: 6, loop: true,  duration: 0.30, minY: 447, maxY: 589 },
  jump: { url: dogJumpUrl, frames: 5, loop: false, duration: 0.65, minY: 327, maxY: 647 },
  sit:  { url: dogSitUrl,  frames: 4, loop: false, duration: 0.55, minY: 344, maxY: 664 },
  bark: { url: dogBarkUrl, frames: 4, loop: true,  duration: 0.40, minY: 349, maxY: 630 },
};

export default function Sprite({ state, animKey }: { state: DogState; animKey: number }) {
  const cfg = SPRITES[state];

  // Original frame width (all frames are equal horizontal slices of the square sheet)
  const origFrameW  = 1024 / cfg.frames;

  // Displayed dimensions (scale down uniformly)
  const dispFrameW  = Math.round(origFrameW  * SCALE);           // width of one frame on screen
  const dispTotalW  = dispFrameW * cfg.frames;                   // full bg strip width
  const dispSheetH  = Math.round(1024         * SCALE);           // full bg height (614 px at 0.6)

  // Clip window: only show the rows that contain actual dog pixels
  const clipH       = Math.round((cfg.maxY - cfg.minY) * SCALE); // container height
  const bgPosY      = -Math.round(cfg.minY              * SCALE); // shift bg up to expose dog

  const iterCount = cfg.loop ? 'infinite' : '1';
  const fillMode  = cfg.loop ? 'none'     : 'forwards';

  return (
    <div
      key={`${state}-${animKey}`}
      style={{
        position: 'relative',
        width:    `${dispFrameW}px`,
        height:   `${clipH}px`,
        overflow: 'hidden',
        /* CSS custom property consumed by the sprite-scroll keyframe */
        ['--anim-end' as string]: `-${dispTotalW}px`,
      }}
    >
      <div
        style={{
          width:               `${dispFrameW}px`,
          height:              `${clipH}px`,
          backgroundImage:     `url(${cfg.url})`,
          backgroundRepeat:    'no-repeat',
          backgroundSize:      `${dispTotalW}px ${dispSheetH}px`,
          backgroundPositionX: '0px',
          backgroundPositionY: `${bgPosY}px`,
          imageRendering:      'auto',
          animation:           `sprite-scroll ${cfg.duration}s steps(${cfg.frames}, start) ${iterCount} ${fillMode}`,
        }}
      />
    </div>
  );
}
