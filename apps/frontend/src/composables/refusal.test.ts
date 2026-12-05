// An action the vehicle's state stops is refused with an error toast that says why; one that may go on is not.
import { expect, it } from 'vitest'
import { refused } from './refusal'
import { createToasts } from './toasts'

it('refuses with an error toast that says why, and lets an action with no reason go on', () => {
  const toasts = createToasts()

  expect(refused(null, toasts)).toBe(false)
  expect(refused('', toasts)).toBe(false)
  expect(toasts.visible.value).toHaveLength(0)

  expect(refused('The vehicle is armed. Disarm it to calibrate.', toasts)).toBe(true)
  expect(toasts.visible.value.map(toast => [toast.severity, toast.text]))
    .toEqual([['error', 'The vehicle is armed. Disarm it to calibrate.']])
})

it('makes the same refusal twice one toast with a count', () => {
  const toasts = createToasts()

  refused('The vehicle is armed.', toasts)
  refused('The vehicle is armed.', toasts)

  expect(toasts.visible.value).toHaveLength(1)
  expect(toasts.visible.value[0]?.count).toBe(2)
})
