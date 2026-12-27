// Latch & Pot event boundary. See docs/SCORING-API.md for the adapter protocol.
import { bloomRule } from './bloom.mjs'
import { normaliseOutline, components, allComplete } from './geometry.mjs'
import { makePot } from './pot.mjs'
import { RANK_PERMILLE } from './ranks.mjs'

export { RANK_PERMILLE }
export const DEFAULT_RULE = bloomRule
const calm = ['Free-Lay', 'Grow', 'Bound', 'Locked']
const modes = [...calm, 'Fill', 'Stepped', 'Clear', 'Follow', 'Shatter']
const causes = ['playerLay', 'playerErase', 'playerTap', 'automatic']
const count = n => Number.isSafeInteger(n) && n >= 0
const id = x => Number.isSafeInteger(x) || (typeof x === 'string' && x.length > 0)
const record = x => x !== null && typeof x === 'object' && !Array.isArray(x)
const unique = xs => Array.isArray(xs) && Array.from(xs).every(id) && new Set(xs).size === xs.length
const freeze = Object.freeze

function check(condition, reason = 'invalid-event') {
  if (!condition) throw new RangeError(reason)
}

function validateBoard(e) {
  check(Array.isArray(e.tiles), 'invalid-tiles')
  const ids = new Set()
  for (const tile of e.tiles) {
    check(id(tile?.id) && !ids.has(String(tile.id)), 'invalid-tile-id')
    ids.add(String(tile.id))
    normaliseOutline(tile.polygon)
  }
  if (e.adjacency !== undefined) {
    check(record(e.adjacency) && Object.values(e.adjacency).every(unique), 'invalid-adjacency')
  }
}

// A re-emitted board (even in a different tile order) is not a new placement.
function sameTiles(a, b) {
  if (a.length !== b.length) return false
  const outlines = new Map(a.map(t => [t.id, t.polygon]))
  return b.every(({ id, polygon }) => {
    const old = outlines.get(id)
    return old?.length === polygon.length &&
      polygon.every(([x, y], i) => old[i][0] === x && old[i][1] === y)
  })
}

function cutFacts(frame) {
  const live = frame.tiles.map(t => String(t.id))
  const graph = Object.fromEntries(Object.entries(frame.adjacency).map(([k, v]) => [k, v.map(String)]))
  const groups = components(graph, live)
  const forced = allComplete(graph, live)
  let tailPoints = 0
  if (forced) for (const group of groups) {
    const n = Math.min(7, group.length)
    tailPoints += 5 * n * (n - 1)
  }
  return { islands: groups.filter(g => g.length <= 2).length, forced, tailPoints }
}

function engine(pace, ranks, rule) {
  let sessionId = null, seq = -1, now = 0, turn = null
  let history = [], index = -1, log = []
  const retired = new Set(), seen = new Set(), turns = new Set()
  const boards = new Set(), entries = new Set(), pots = new Map(), pauses = new Set()
  const current = () => history[index]
  const pot = () => pots.get(current()?.boardId)

  function view() {
    const f = current()
    // A branch made by a non-tap can discard a redo without calling pot.tap.
    const flow = pot() ? freeze({ ...pot().view(), canUndo: f.tapped,
      canRedo: history[index + 1]?.tapped ?? false }) : null
    return freeze({
      sessionId, boardId: f?.boardId ?? null, historyEntryId: f?.historyEntryId ?? null,
      turnId: turn?.turnId ?? null, mode: f?.mode ?? null, setIndex: f?.setIndex ?? null,
      total: flow ? flow.bank + flow.held : f?.total ?? 0,
      B0: f?.B0 ?? 0, P: f?.P ?? 0, kinds: f?.kinds ?? freeze({}),
      factor: f?.factor ?? 1000, solved: f?.solved ?? false, frozen: f?.frozen ?? false,
      blocked: f?.blocked ?? false, inputBlocked: flow?.blocked ?? false,
      pot: flow, canUndo: index > 0, canRedo: index + 1 < history.length
    })
  }

  function evaluate(frame) {
    const { P, kinds, total } = rule.evaluate(frame.tiles, frame.B0)
    check(count(P) && count(total) && record(kinds) && Object.values(kinds).every(count), 'invalid-rule')
    return { ...frame, P, kinds: freeze({ ...kinds }), total }
  }

  function push(frame) {
    for (let i = index + 1; i < history.length; i++) {
      if (history[i].boardId !== frame.boardId) pots.delete(history[i].boardId)
    }
    index++
    history.length = index
    history.push(frame)
    entries.add(frame.historyEntryId)
  }

  function open(e, fresh) {
    check(modes.includes(e.mode) && count(e.setIndex) && id(e.historyEntryId), 'invalid-opening')
    check(['opening', 'reset', undefined].includes(e.cause), 'invalid-cause')
    check(fresh || (!boards.has(e.boardId) && !entries.has(e.historyEntryId)), 'reused-id')
    validateBoard(e)
    let frame = {
      mode: e.mode, setIndex: e.setIndex, boardId: e.boardId, historyEntryId: e.historyEntryId,
      tiles: e.tiles, adjacency: e.adjacency, solved: e.solved ?? false, blocked: e.blocked ?? false,
      factor: e.mode === 'Bound' ? ranks[e.setIndex] ?? 1000 : 1000,
      frozen: e.mode === 'Bound' && !!e.solved, total: 0, tapped: false
    }
    if (calm.includes(e.mode)) {
      frame.B0 = rule.open(frame.tiles)
      check(count(frame.B0), 'invalid-rule')
      frame = evaluate(frame)
    }
    if (fresh) {
      if (sessionId !== null) retired.add(sessionId)
      sessionId = e.sessionId
      log = []
      for (const set of [seen, turns, boards, entries]) set.clear()
    }
    if (fresh || current().mode !== e.mode) {
      history = []
      index = -1
      pots.clear()
      pauses.clear()
    }
    turn = null
    boards.add(e.boardId)
    if (e.mode === 'Shatter') {
      const next = makePot({ pace })
      for (const reason of pauses) next.pause(reason, e.now)
      next.tick(e.now)
      pots.set(e.boardId, next)
    }
    push(frame)
  }

  function commit(e) {
    validateBoard(e)
    const previous = turn.frame
    const removed = e.removedIds === undefined ? [] : e.removedIds
    check(unique(removed), 'invalid-removals')
    if (pot()) {
      const live = new Set(previous.tiles.map(t => t.id))
      for (const key of removed) check(live.delete(key), 'invalid-removals')
      check(live.size === e.tiles.length && e.tiles.every(t => live.has(t.id)), 'invalid-removals')
      check(e.adjacency !== undefined || previous.adjacency !== undefined, 'missing-adjacency')
    }
    return {
      ...turn, commits: turn.commits + 1, removed: turn.removed.concat(removed),
      frame: { ...previous, tiles: e.tiles, adjacency: e.adjacency ?? previous.adjacency,
        solved: e.solved ?? previous.solved, blocked: e.blocked ?? previous.blocked }
    }
  }

  function finish(e, entry) {
    if (!turn.commits) {
      pot()?.tick(e.now)
      turn = null
      return {}
    }
    check(id(entry) && !entries.has(entry), 'invalid-entry')
    const before = current()
    let frame = { ...turn.frame, historyEntryId: entry, tapped: false,
      solved: e.solved ?? turn.frame.solved, blocked: e.blocked ?? turn.frame.blocked }
    const player = turn.cause !== 'automatic'
    let payment = {}
    if (calm.includes(frame.mode)) {
      const changed = !sameTiles(before.tiles, frame.tiles)
      if (changed) frame = evaluate(frame)
      if (before.frozen || !player || !changed) frame.total = before.total
      if (before.frozen) frame.solved = true
      if (frame.mode === 'Bound' && player && frame.solved && !before.frozen) {
        frame.total = Math.floor(frame.total * frame.factor / 1000)
        frame.frozen = true
      }
      payment.scored = player && changed && frame.total > before.total
    }
    if (pot()) {
      const tap = player && turn.removed.length > 0
      const facts = tap && cutFacts(frame)
      pot().tick(e.now)
      if (tap) {
        payment = pot().tap({ eventId: e.eventId, now: e.now, removedIds: turn.removed, ...facts })
        check(payment.ok, payment.reason)
        frame.tapped = true
      }
    }
    push(frame)
    turn = null
    return payment
  }

  function move(e) {
    check(!turn, 'turn-active')
    check(['undo', 'redo'].includes(e.direction), 'invalid-direction')
    const target = e.targetHistoryEntryId ?? e.historyEntryId
    check(id(target), 'invalid-entry')
    check(target !== current().historyEntryId, 'already-restored')
    const undo = e.direction === 'undo'
    const next = index + (undo ? -1 : 1)
    const dest = history[next]
    check(dest?.historyEntryId === target, 'stale-history')
    check(e.boardId === current().boardId || e.boardId === dest.boardId, 'stale-board')
    pot()?.tick(e.now)
    if ((undo ? current() : dest).tapped) {
      const result = pot()[e.direction](e.now)
      check(result.ok, result.reason)
    }
    index = next
    pot()?.tick(e.now)
  }

  function apply(e) {
    check(record(e) && id(e.sessionId) && id(e.eventId) && id(e.boardId), 'missing-id')
    const fresh = e.sessionId !== sessionId
    check(!retired.has(e.sessionId) && (!fresh || e.type === 'boardOpened'), 'stale-session')
    check(fresh || !seen.has(e.eventId), 'duplicate')
    check(count(e.seq) && (fresh || e.seq > seq), 'out-of-order')
    check(count(e.now) && (fresh || e.now >= now), 'invalid-time')
    for (const flag of [e.solved, e.blocked]) check(flag === undefined || typeof flag === 'boolean')
    if (e.type === 'boardOpened') return open(e, fresh)
    if (e.type === 'historyRestored') return move(e)
    const f = current()
    check(e.boardId === f.boardId, 'stale-board')
    check((e.mode === undefined || e.mode === f.mode) &&
      (e.setIndex === undefined || e.setIndex === f.setIndex), 'board-mismatch')
    if (e.type === 'tick') {
      pot()?.tick(e.now)
      return
    }
    if (e.type === 'pause' || e.type === 'resume') {
      check(['menu', 'hidden', 'inputBlocked', 'settled'].includes(e.reason), 'invalid-reason')
      if (pot()) {
        for (const p of pots.values()) p[e.type](e.reason, e.now)
        if (e.type === 'pause') pauses.add(e.reason)
        else pauses.delete(e.reason)
      }
      return
    }
    check(['turnOpened', 'commit', 'turnFinished'].includes(e.type), 'invalid-type')
    check(id(e.turnId), 'missing-turn')
    check(!pot()?.view().blocked, 'blocked')
    if (e.historyEntryId !== undefined) check(id(e.historyEntryId), 'invalid-entry')
    if (e.type === 'turnOpened') {
      check(!turn && !turns.has(e.turnId), 'stale-turn')
      check(causes.includes(e.cause), 'invalid-cause')
      turn = { turnId: e.turnId, cause: e.cause, frame: f, commits: 0, removed: [], entry: e.historyEntryId }
      turns.add(e.turnId)
    } else {
      check(turn?.turnId === e.turnId, 'stale-turn')
      check(e.cause === undefined || e.cause === turn.cause, 'invalid-cause')
      const entry = e.historyEntryId ?? turn.entry
      if (e.type === 'turnFinished') return finish(e, entry)
      turn = { ...commit(e), entry }
    }
    pot()?.tick(e.now)
  }

  function ingest(input) {
    const before = view()
    const pending = turn
    let e, payment
    try {
      e = structuredClone(input)
      payment = apply(e)
    } catch (error) {
      const reason = error instanceof RangeError ? error.message : 'invalid-event'
      return freeze({ result: freeze({ ok: false, reason, scored: false, refillMs: 0 }),
        view: before, delta: null })
    }
    seen.add(e.eventId)
    seq = e.seq
    now = e.now
    log.push(e)
    const after = view()
    const newKinds = Object.keys(after.kinds).filter(k => !Object.hasOwn(before.kinds, k))
    const result = freeze({ ok: true, reason: null, scored: payment?.scored ?? false,
      refillMs: payment?.refillMs ?? 0 })
    const finished = e.type === 'turnFinished'
    return freeze({ result, view: after, delta: freeze({ before, after, type: e.type,
      cause: finished ? pending.cause : e.cause ?? null,
      commits: finished ? pending.commits : 0, removedCount: finished ? pending.removed.length : 0,
      points: after.total - before.total, newKinds: freeze(newKinds) }) })
  }

  return {
    ingest, view,
    diagnostics: () => freeze({ seq, now, events: seen.size, historyLength: history.length,
      index, commits: turn?.commits ?? 0 }),
    snapshot: () => structuredClone({ version: 1, pace, ranks, retired: [...retired], events: log }),
    load(save) {
      if (save?.version !== 1 || save.pace !== pace || !record(save.ranks)
          || Object.keys(save.ranks).length !== Object.keys(ranks).length
          || Object.keys(ranks).some(k => save.ranks[k] !== ranks[k])
          || !unique(save.retired) || !Array.isArray(save.events)) throw new TypeError('Invalid snapshot')
      for (const key of save.retired) retired.add(key)
      for (const e of save.events) {
        if ((sessionId !== null && sessionId !== e?.sessionId) || !ingest(e).result.ok)
          throw new TypeError('Invalid snapshot event')
      }
    }
  }
}

export function createScorer({ pace = 'standard', ranks = RANK_PERMILLE, rule = DEFAULT_RULE } = {}) {
  makePot({ pace }) // Validate even when starting in calm play.
  if (!record(ranks) || Object.entries(ranks).some(([k, v]) =>
    !count(Number(k)) || String(Number(k)) !== k || !count(v) || v < 1000 || v > 1200))
    throw new RangeError('Invalid ranks')
  if (typeof rule?.open !== 'function' || typeof rule.evaluate !== 'function')
    throw new TypeError('Invalid rule')
  const factors = freeze({ ...ranks })
  const build = () => engine(pace, factors, rule)
  let active = build()
  return freeze({
    ingest: e => active.ingest(e), view: () => active.view(),
    diagnostics: () => active.diagnostics(), snapshot: () => active.snapshot(),
    restore(save) {
      const next = build()
      next.load(save)
      active = next
      return active.view()
    }
  })
}
