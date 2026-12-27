// Author hook for the Latch & Pot core (e03 integration). Wraps docs/SCORING-API.md.
// The hook owns seq, event and turn identities and reads time only through the
// injected now(), so core never reads a global clock or counter. The author
// supplies board/history IDs, world polygons, stable adjacency, cause and solved.
//
// Call order around one player action (see README.md, "Author call sites"):
//   const gate = hook.canAct()          // BEFORE touching the board
//   if (!gate.ok) return                // blocked: do not mutate
//   hook.turnOpened({ cause: 'playerLay' })
//   ...mutate the board, then after each state assignment:
//   hook.commit({ tiles })              // Fill: one commit per step, same turn
//   hook.turnFinished({ historyEntryId })
// Undo/redo have no turn opener in the game: call historyRestored after the move.
// Never infer a reset from tile count: call boardOpened({ cause: 'reset', ... }).
import { cueFor, createCueMemory, CALM_MODES, FLOW_MODES } from './cues.mjs'

/**
 * @typedef {object} HookReply
 * @property {boolean} ok
 * @property {string|null} reason   Core reason, or hook-local 'no-board' | 'no-turn' | 'turn-open'.
 * @property {object|null} result   Core result (null when the hook refused locally).
 * @property {object} view          Frozen core view after the call.
 * @property {object|null} delta    Core delta, null on rejection.
 * @property {ReadonlyArray<object>} cues  Semantic descriptors from cueFor.
 * @property {string|number} [turnId]     Set by turnOpened.
 */

/**
 * @typedef {object} HookOptions
 * @property {() => number} now  Monotonic milliseconds (floored, never allowed to go back).
 * @property {string|number} sessionId  Fresh per page load / reload.
 * @property {object|(() => object)} [cueOptions]  CueOptions, or a getter read on every call.
 */

/**
 * Attach an author hook to a scorer from createScorer().
 * @param {{ingest: Function, view: Function}} scorer
 * @param {HookOptions} options
 */
export function attachAuthorHook(scorer, { now, sessionId, cueOptions = {} } = {}) {
  if (typeof scorer?.ingest !== 'function' || typeof scorer.view !== 'function')
    throw new TypeError('attachAuthorHook: scorer must come from createScorer()')
  if (typeof now !== 'function') throw new TypeError('attachAuthorHook: now must be a function')
  if (!(Number.isSafeInteger(sessionId) || (typeof sessionId === 'string' && sessionId)))
    throw new TypeError('attachAuthorHook: sessionId must be a nonempty string or safe integer')

  const memory = createCueMemory()
  let seq = 0, turns = 0, last = 0, turnId = null, opened = false

  function clock() {
    const t = Math.floor(now())
    if (!Number.isSafeInteger(t) || t < 0) throw new RangeError('attachAuthorHook: now() must return nonnegative milliseconds')
    last = Math.max(last, t)
    return last
  }

  const cueSettings = () => ({ ...(typeof cueOptions === 'function' ? cueOptions() : cueOptions), memory })

  function refuse(reason) {
    return Object.freeze({ ok: false, reason, result: null, view: scorer.view(), delta: null, cues: Object.freeze([]) })
  }

  // One author call is one core event. An author-supplied eventId (for example the
  // game's own action key) lets the core reject a duplicate delivery of that action.
  function send(type, fields = {}) {
    const { eventId, ...rest } = fields
    seq++
    const event = {
      boardId: scorer.view().boardId, ...rest, type, sessionId, seq, now: clock(),
      eventId: eventId === undefined ? `hook:${seq}` : `author:${eventId}`
    }
    const reply = scorer.ingest(event)
    return Object.freeze({ ok: reply.result.ok, reason: reply.result.reason, result: reply.result,
      view: reply.view, delta: reply.delta, cues: cueFor(reply.delta, cueSettings()) })
  }

  /** Open, import, reload or reset a board. Requires fresh boardId and historyEntryId. */
  function boardOpened(board = {}) {
    const reply = send('boardOpened', { cause: 'opening', ...board })
    if (reply.ok) { opened = true; turnId = null }
    return reply
  }

  /** Open a turn after canAct().ok. Returns the hook-made turnId. */
  function turnOpened({ cause, historyEntryId, eventId } = {}) {
    if (!opened) return refuse('no-board')
    if (turnId !== null) return refuse('turn-open')
    const id = `${sessionId}:turn:${++turns}`
    const reply = send('turnOpened', { turnId: id, cause, historyEntryId, eventId })
    if (reply.ok) turnId = id
    return Object.freeze({ ...reply, turnId: reply.ok ? id : null })
  }

  /** Report the full board after a state assignment. Fill sends many in one turn. */
  function commit(fields = {}) {
    if (turnId === null) return refuse('no-turn')
    return send('commit', { ...fields, turnId })
  }

  /** Close the turn. Without commits it is a miss (Follow taps that change no tiles). */
  function turnFinished(fields = {}) {
    if (turnId === null) return refuse('no-turn')
    const reply = send('turnFinished', { ...fields, turnId })
    if (reply.ok) turnId = null
    return reply
  }

  /** One adjacent undo/redo step to the destination historyEntryId, outside a turn. */
  function historyRestored({ direction, historyEntryId, boardId, eventId } = {}) {
    if (!opened) return refuse('no-board')
    const fields = { direction, historyEntryId, eventId }
    if (boardId !== undefined) fields.boardId = boardId
    return send('historyRestored', fields)
  }

  const pauseLike = type => reason => opened ? send(type, { reason }) : refuse('no-board')
  /** Advance to now(). Cues fire only on transitions, so frequent ticks are cheap and quiet. */
  const tick = () => opened ? send('tick') : refuse('no-board')

  /**
   * Gate a player action. Call BEFORE mutating the board: it advances the clock
   * first, so an expiry or block is known before the move and score and board
   * cannot diverge. ok=false means do not mutate. earns=false means the move
   * is legal (for example leisure cleanup after expiry or settlement) but scores nothing.
   */
  function canAct() {
    if (!opened) return Object.freeze({ ok: false, earns: false, reason: 'no-board', view: scorer.view(), cues: Object.freeze([]) })
    if (turnId !== null) return Object.freeze({ ok: false, earns: false, reason: 'turn-open', view: scorer.view(), cues: Object.freeze([]) })
    const reply = tick()
    const v = reply.view
    let earns = CALM_MODES.includes(v.mode) && !v.frozen
    if (FLOW_MODES.includes(v.mode) && v.pot) earns = !v.pot.expired && !v.pot.settled && !v.pot.paused
    const ok = reply.ok && !v.inputBlocked
    return Object.freeze({ ok, earns: ok && earns, reason: ok ? null : reply.reason ?? 'blocked', view: v, cues: reply.cues })
  }

  return Object.freeze({
    boardOpened, turnOpened, commit, turnFinished, historyRestored,
    pause: pauseLike('pause'), resume: pauseLike('resume'), tick, canAct,
    /** Read-only identities, for debugging and save files. */
    state: () => Object.freeze({ sessionId, seq, turnId, now: last })
  })
}
