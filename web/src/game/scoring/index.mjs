// Public entry point of the zero-dependency Latch & Pot scorer. ESM, no build step.
//   import { createScorer, attachAuthorHook, cueFor } from './scoring/index.mjs'
export { createScorer, DEFAULT_RULE, RANK_PERMILLE } from './core.mjs'
export { LADDER, LADDER_PERMILLE } from './ladder.mjs'
export { makePot } from './pot.mjs'
export { bloomRule } from './bloom.mjs'
export { bloomPotential, closedCorners, kindKey, components, islands, allComplete, V_TABLE } from './geometry.mjs'
export { attachAuthorHook } from './adapter.mjs'
export {
  cueFor, createCueMemory, CUE_DEFAULTS, AUDIO_IDS, LOW_CLOCK_MS,
  CALM_MODES, QUIET_MODES, FLOW_MODES
} from './cues.mjs'

/** Mode map: pace and cue policy per mode. Tuning detail: docs/PER-MODE-TUNING.md. */
export const MODE_MAP = Object.freeze({
  'Free-Lay': Object.freeze({ timed: false, scored: true, cues: 'calm opt-in' }),
  Grow: Object.freeze({ timed: false, scored: true, cues: 'calm opt-in' }),
  Bound: Object.freeze({ timed: false, scored: true, cues: 'calm opt-in' }),
  Locked: Object.freeze({ timed: false, scored: true, cues: 'calm opt-in' }),
  Fill: Object.freeze({ timed: false, scored: false, cues: 'none' }),
  Stepped: Object.freeze({ timed: false, scored: false, cues: 'none' }),
  Clear: Object.freeze({ timed: false, scored: false, cues: 'none' }),
  Follow: Object.freeze({ timed: false, scored: false, cues: 'none' }),
  Shatter: Object.freeze({ timed: true, scored: true, cues: 'flow' })
})
