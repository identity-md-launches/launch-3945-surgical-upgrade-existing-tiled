// Shatter, repaired Latch & Pot (e02 flow/default). One instance per board.
// Geometry and time are inputs. See docs/POT-CONTRACT.md for the adapter contract.
const reasons = ['hidden', 'menu', 'inputBlocked', 'settled']
const validId = id => (typeof id === 'string' && id.length > 0) || Number.isSafeInteger(id)
const copyEntry = entry => ({ ...entry, ids: [...entry.ids] })
const count = n => Number.isSafeInteger(n) && n >= 0

export function makePot({ pace = 'standard' } = {}) {
  if (!['standard', 'relaxed', 'off'].includes(pace)) throw new RangeError('Invalid pace')
  const scale = pace === 'relaxed' ? 2 : 1
  const timed = pace !== 'off'
  let last = null, ms = timed ? 15000 * scale : null
  let started = false, expired = false, settled = false
  let bank = 0, held = 0
  let pauses = new Set(), paid = new Set(), seen = new Set()
  let past = [], future = [], removed = new Set()

  const islands = () => past.at(-1)?.islands ?? 0
  const frozen = () => settled || pauses.size > 0
  const blocked = () => [...pauses].some(reason => reason !== 'settled')

  function view() {
    return Object.freeze({
      pace, bank, held, ms, islands: islands(), started, expired, settled,
      paused: frozen(), blocked: blocked(), canUndo: past.length > 0, canRedo: future.length > 0
    })
  }

  function result(reason = null, scored = false, refillMs = 0) {
    return Object.freeze({ ...view(), ok: reason === null, reason, scored, refillMs })
  }

  // Consume elapsed active time once, before changing a pause or the history.
  function advance(now) {
    if (!count(now) || (last !== null && now < last)) return false
    if (timed && started && !expired && !frozen()) {
      ms -= now - last
      if (ms < 0) {
        expired = true
        ms = held = 0
        // Only banks on the active path survive. Redo still moves geometry.
        for (const entry of future) {
          entry.bankDelta = entry.heldDelta = 0
          entry.settles = false
        }
      }
    }
    last = now
    return true
  }

  function apply(entry, sign) {
    for (const id of entry.ids) {
      if (sign > 0) removed.add(id)
      else removed.delete(id)
    }
    bank += sign * entry.bankDelta
    if (!expired) {
      held += sign * entry.heldDelta
      if (entry.settles) settled = sign > 0
    }
  }

  function tap({ eventId, now, removedIds, islands: next, forced = false, tailPoints = 0 } = {}) {
    if (!advance(now)) return result('invalid-time')
    if (blocked()) return result('blocked')
    if (!validId(eventId) || !count(next) || typeof forced !== 'boolean' || !count(tailPoints) ||
        !Array.isArray(removedIds) || !removedIds.length ||
        !Array.from(removedIds).every(validId)) return result('invalid-tap')
    if (seen.has(eventId) || new Set(removedIds).size !== removedIds.length ||
        removedIds.some(id => removed.has(id))) return result('duplicate')

    const entry = { ids: [...removedIds], islands: next, bankDelta: 0, heldDelta: 0, settles: false }
    const scored = !expired && !frozen()
    let refill = 0
    if (scored) {
      const r = Math.min(7, removedIds.length)
      const points = 5 * r * (r - 1) + (r >= 3 && next === 0 ? 15 : 0)
      const total = held + points + (forced ? tailPoints : 0)
      if (!Number.isSafeInteger(bank + total)) return result('overflow')
      if (forced || next === 0) entry.bankDelta = total
      entry.heldDelta = total - entry.bankDelta - held
      entry.settles = forced

      if (!started) {
        started = true
        for (const id of removedIds) paid.add(id)
      } else if (timed) {
        const fresh = removedIds.filter(id => !paid.has(id))
        const clean = r >= 3 && next <= islands() ? 1000 * fresh.length : 0
        const rescue = held > 0 && next === 0 && fresh.length ? 3000 : 0
        const grant = Math.max(clean, rescue) * scale
        if (grant) {
          refill = Math.min(grant, 20000 * scale - ms)
          ms += refill
          // Even a capped grant consumes eligibility.
          for (const id of fresh) paid.add(id)
        }
      }
    }
    seen.add(eventId)
    future.length = 0
    past.push(entry)
    apply(entry, 1)
    return result(null, scored, refill)
  }

  function move(now, from, to, sign) {
    if (!advance(now)) return result('invalid-time')
    if (!from.length) return result('empty-history')
    const entry = from.pop()
    apply(entry, sign)
    to.push(entry)
    return result()
  }

  function pauseChange(reason, now, add) {
    if (!advance(now)) return result('invalid-time')
    if (!reasons.includes(reason)) return result('invalid-reason')
    if (add) pauses.add(reason)
    else pauses.delete(reason)
    return result()
  }

  function snapshot() {
    return {
      version: 1, pace, last, ms, started, expired, settled, bank, held,
      pauses: [...pauses], paid: [...paid], seen: [...seen],
      past: past.map(copyEntry), future: future.map(copyEntry)
    }
  }

  // Trusted same-version save data only. Copy containers in both directions.
  function restore(save) {
    if (save?.version !== 1 || save.pace !== pace) throw new TypeError('Incompatible pot snapshot')
    const nextPast = save.past.map(copyEntry)
    const nextFuture = save.future.map(copyEntry)
    const sets = [save.pauses, save.paid, save.seen].map(values => new Set(values))
    ;[pauses, paid, seen] = sets
    ;({ last, ms, started, expired, settled, bank, held } = save)
    removed = new Set(nextPast.flatMap(entry => entry.ids))
    past = nextPast
    future = nextFuture
    return view()
  }

  return {
    tap, view, snapshot, restore,
    undo: now => move(now, past, future, -1),
    redo: now => move(now, future, past, 1),
    pause: (reason, now) => pauseChange(reason, now, true),
    resume: (reason, now) => pauseChange(reason, now, false),
    tick: now => result(advance(now) ? null : 'invalid-time')
  }
}
