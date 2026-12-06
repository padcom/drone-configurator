// The vehicle's armed state, and what it stops: one decision for every page (a state that is not known counts as armed).
import { expect, it } from 'vitest'
import { armedStateOf, disarmedBlock, vehicleBlock } from './armed'

it('says what stops an action that needs a connected vehicle known to be disarmed, the first that applies', () => {
  expect(vehicleBlock(false, false)).toBe('offline')
  expect(vehicleBlock(false, undefined)).toBe('offline')
  expect(vehicleBlock(true, undefined)).toBe('unknown')
  expect(vehicleBlock(true, true)).toBe('armed')
  expect(vehicleBlock(true, false)).toBeNull()
})

it('gives the caller\'s own reason for a state that is not known and for an armed vehicle', () => {
  const reasons = { unknown: 'page.unknown', armed: 'page.armed' }

  expect([undefined, true, false].map(armed => disarmedBlock(armed, reasons))).toEqual(['page.unknown', 'page.armed', null])
  expect([undefined, true, false].map(armedStateOf)).toEqual(['unknown', 'armed', 'disarmed'])
})
