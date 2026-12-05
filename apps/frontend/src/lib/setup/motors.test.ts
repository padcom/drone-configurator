import { expect, it } from 'vitest'
import {
  MOTOR_PARAMS,
  PWM_TYPES,
  SPIN_RANGES,
  spinProblem,
} from './motors'

it('lists the four parameters of the page, and names each protocol once', () => {
  expect(MOTOR_PARAMS).toEqual(['MOT_PWM_TYPE', 'MOT_SPIN_ARM', 'MOT_SPIN_MIN', 'MOT_SPIN_MAX'])
  expect(new Set(PWM_TYPES.map(type => type.value)).size).toBe(PWM_TYPES.length)
  expect(PWM_TYPES.find(type => type.value === 6)?.label).toBe('DShot600')
  // ArduPilot's list ends with PWMRange (8) and PWMAngle (9)
  expect(PWM_TYPES.map(type => type.label).slice(-2)).toEqual(['PWMRange', 'PWMAngle'])
})

it('holds each spin threshold to the range ArduPilot documents for it', () => {
  expect(SPIN_RANGES).toEqual({ MOT_SPIN_ARM: [0, 0.2], MOT_SPIN_MIN: [0, 0.25], MOT_SPIN_MAX: [0.9, 1] })
})

it('says the thresholds are out of order only when arm is above min, or min is above max (equal is valid)', () => {
  expect(spinProblem(0.1, 0.15, 0.95)).toBeNull()
  expect(spinProblem(0.15, 0.15, 0.95)).toBeNull()
  expect(spinProblem(0, 0, 0.95)).toBeNull()
  expect(spinProblem(0.1, 0.95, 0.95)).toBeNull()
  expect(spinProblem(0.2, 0.15, 0.95)).toBe('order')
  expect(spinProblem(0.1, 0.99, 0.95)).toBe('order')
  // a threshold the vehicle does not have is not judged
  expect(spinProblem(null, 0.15, 0.95)).toBeNull()
  expect(spinProblem(0.1, null, 0.95)).toBeNull()
  expect(spinProblem(0.1, 0.15, null)).toBeNull()
})
