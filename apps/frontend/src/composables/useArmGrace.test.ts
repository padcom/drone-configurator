// The armed state every page goes by: the heartbeat's, but not known for a moment after an arm, on every page alike.
import { afterEach, expect, it } from 'vitest'
import { telemetryAt } from '@/mock/fixtures'
import { armMayBeOn, armedNow, forgetArmGrace } from './useArmGrace'

afterEach(forgetArmGrace)

it('is the heartbeat\'s state, not known when it is old, and not known for a moment after an arm', () => {
  const disarmed = { ...telemetryAt(0), armed: false, heartbeatAgeMs: 100 }

  expect(armedNow(null)).toBeUndefined()
  expect(armedNow(disarmed)).toBe(false)
  expect(armedNow({ ...disarmed, heartbeatAgeMs: 5000 })).toBeUndefined()
  expect(armedNow({ ...disarmed, armed: true })).toBe(true)

  armMayBeOn(60_000)
  expect(armedNow(disarmed)).toBeUndefined()
  expect(armedNow({ ...disarmed, armed: true })).toBe(true)
  forgetArmGrace()
  expect(armedNow(disarmed)).toBe(false)
})
