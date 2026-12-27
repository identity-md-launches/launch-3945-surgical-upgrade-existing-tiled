// Semantic cue descriptors for the Latch & Pot scorer (e03 integration).
// Pure data: no DOM, clock, audio playback, samples, notes, synthesis or music.
// The game decides how (or whether) to render each descriptor. See README.md.
//
//   const memory = createCueMemory()
//   const cues = cueFor(reply.delta, { memory, audioEnabled: true })
//
// Rules (from the e03 integration brief):
// - Calm modes (Free-Lay, Grow, Bound, Locked): nothing unless calmCues is true.
//   Then only a newly discovered corner kind on a player lay gets slowRingFade,
//   or staticOutline under reducedMotion. Never on repeats, removals, undo or idle.
// - Fill, Stepped, Clear, Follow: never any cue.
// - Shatter: heldText + dashedIslands, bankText + cleanOutline, settledBarFade,
//   lowClock (visual only, below 3000 ms), silent expiredText. pace 'off' has no
//   clock cues. Optional audio IDs held/bank/settled only, one per logical event.
// - Each cue fires on a state transition, so repeated ticks cannot flood cues.

/** Modes that score calmly and stay untimed. */
export const CALM_MODES = Object.freeze(['Free-Lay', 'Grow', 'Bound', 'Locked'])
/** Modes that never score and never cue. */
export const QUIET_MODES = Object.freeze(['Fill', 'Stepped', 'Clear', 'Follow'])
/** The one timed flow mode. */
export const FLOW_MODES = Object.freeze(['Shatter'])
/** Only semantic IDs. The author maps them to sounds of their own choosing, or none. */
export const AUDIO_IDS = Object.freeze(['held', 'bank', 'settled'])
/** Remaining milliseconds below which the (visual only) low-clock cue appears. */
export const LOW_CLOCK_MS = 3000

/**
 * @typedef {object} CueOptions
 * @property {boolean} [muted=false] Suppress every audio descriptor.
 * @property {boolean} [audioEnabled=false] Opt in to semantic audio descriptors.
 * @property {boolean} [reducedMotion=false] Replace motion with static equivalents.
 * @property {boolean} [calmCues=false] Opt in to new-kind cues in calm modes.
 * @property {CueMemory} [memory] Per-board discovered-kind memory (see createCueMemory).
 */
export const CUE_DEFAULTS = Object.freeze({
  muted: false, audioEnabled: false, reducedMotion: false, calmCues: false
})

/**
 * @typedef {object} CueDescriptor
 * @property {'visual'|'text'|'audio'} channel
 * @property {string} name   slowRingFade | staticOutline | heldText | dashedIslands |
 *                           bankText | cleanOutline | settledBarFade | settledBar |
 *                           lowClock | expiredText | held | bank | settled
 * @property {boolean} motion  True only for gentle fades; always false under reducedMotion.
 * @property {string} boardId
 * @property {object} data     Values to show (points, islands, kind, ms).
 */

/**
 * @typedef {object} CueMemory
 * @property {(boardId: string|number) => Set<string>} kinds Discovered kinds for one board.
 */

/** Per-board discovered-kind suppression that survives erases, undo and redo. */
export function createCueMemory() {
  const boards = new Map()
  return Object.freeze({
    kinds(boardId) {
      const key = String(boardId)
      if (!boards.has(key)) boards.set(key, new Set())
      return boards.get(key)
    }
  })
}

const flag = (value, fallback) => typeof value === 'boolean' ? value : fallback

function settings(options = {}) {
  const o = options ?? {}
  return {
    muted: flag(o.muted, false), audioEnabled: flag(o.audioEnabled, false),
    reducedMotion: flag(o.reducedMotion, false), calmCues: flag(o.calmCues, false),
    memory: o.memory
  }
}

/**
 * Turn one core delta (from scorer.ingest) into frozen semantic descriptors.
 * A null delta (rejected event) gives []. Each name appears at most once and
 * at most one audio ID is returned, so one logical event is one coalesced cue set.
 * @param {object|null} delta
 * @param {CueOptions} [options]
 * @returns {ReadonlyArray<CueDescriptor>}
 */
export function cueFor(delta, options) {
  if (!delta || !delta.after) return Object.freeze([])
  const o = settings(options)
  const { before, after, type } = delta
  const boardId = after.boardId
  const out = []
  const add = (channel, name, motion, data = {}) => {
    if (out.some(c => c.name === name)) return
    out.push(Object.freeze({ channel, name, motion: motion && !o.reducedMotion, boardId,
      data: Object.freeze({ ...data }) }))
  }

  if (CALM_MODES.includes(after.mode)) {
    const known = o.memory?.kinds(boardId)
    const sameBoard = before.boardId === boardId
    const fresh = Object.keys(after.kinds).filter(k => !(known ? known.has(k) :
      sameBoard && Object.hasOwn(before.kinds, k)))
    const discovery = type === 'turnFinished' && delta.cause === 'playerLay' && sameBoard
    // Opening (imported) kinds, automatic growth and history moves are remembered silently.
    if (known) for (const k of Object.keys(after.kinds)) known.add(k)
    if (o.calmCues && discovery) {
      for (const kind of fresh) {
        add('visual', o.reducedMotion ? 'staticOutline' : 'slowRingFade', !o.reducedMotion, { kind })
      }
    }
    return Object.freeze(out)
  }

  const p = after.pot, q = before.boardId === boardId ? before.pot : null
  if (!p || !FLOW_MODES.includes(after.mode)) return Object.freeze(out)
  let audio = null
  // Payment cues only come from a player's tap. Undo, redo, reset and ticks are silent.
  if (type === 'turnFinished' && q && delta.removedCount > 0) {
    if (p.bank > q.bank) {
      add('text', 'bankText', false, { points: p.bank - q.bank, bank: p.bank })
      add('visual', 'cleanOutline', false, {})
      audio = 'bank'
    } else if (p.held > q.held) {
      add('text', 'heldText', false, { held: p.held, points: p.held - q.held })
      add('visual', 'dashedIslands', false, { islands: p.islands })
      audio = 'held'
    }
    if (p.settled && !q.settled) {
      add('visual', o.reducedMotion ? 'settledBar' : 'settledBarFade', true, { bank: p.bank })
      audio = 'settled'
    }
  }
  const clock = p.pace !== 'off' && q && type !== 'historyRestored'
  if (clock && p.expired && !q.expired) add('text', 'expiredText', false, { bank: p.bank })
  const low = v => v.started && !v.expired && !v.settled && v.ms !== null && v.ms < LOW_CLOCK_MS
  if (clock && low(p) && !low(q)) add('visual', 'lowClock', false, { ms: p.ms })
  if (audio && o.audioEnabled && !o.muted) add('audio', audio, false, {})
  return Object.freeze(out)
}
