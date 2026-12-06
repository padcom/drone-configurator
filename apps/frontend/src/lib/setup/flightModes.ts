// The six flight mode slots of a Copter and what chooses between them: FLTMODE1 to FLTMODE6 are the modes, FLTMODE_CH the
// channel of the switch. ArduCopter/Parameters.cpp lines 150 to 192 say which pulse width chooses which slot (up to 1230, to
// 1360, to 1490, to 1620, to 1749, and 1750 up). The names of the modes come from the backend (`vehicle.modes`), never from here.
import { ESCAPE_MODE_NUMBERS } from '@/lib/app/modes'
import { MAX_PULSE, MIN_PULSE } from './radio'

/** The parameters of the slots, in order. */
export const SLOT_PARAMS: readonly string[] = ['FLTMODE1', 'FLTMODE2', 'FLTMODE3', 'FLTMODE4', 'FLTMODE5', 'FLTMODE6']

/** The parameter that names the channel of the mode switch. */
export const CHANNEL_PARAM = 'FLTMODE_CH'

/** Everything the page writes. */
export const MODE_PARAMS: readonly string[] = [...SLOT_PARAMS, CHANNEL_PARAM]

/** The last pulse width (µs) that still chooses each of the first five slots: the sixth takes everything above. */
const SLOT_TOPS: readonly number[] = [1230, 1360, 1490, 1620, 1749]

/** The modes that bring the vehicle back or down by themselves (Copter: RTL 6, Land 9, SmartRTL 21; lib/app/modes.ts). */
export const ESCAPE_MODES: readonly number[] = ESCAPE_MODE_NUMBERS

/** The modes that have a line of help under them (the words are `setup.modes.hint.<number>`). */
export const HINTED_MODES: readonly number[] = [0, 1, 2, 3, 4, 5, 6, 7, 9, 11, 13, 14, 15, 16, 17, 18, 21]

/** The pulse widths a slot answers to: up to a width, from a width up, or between two. */
export type SlotRange
  = | { kind: 'upTo', to: number }
    | { kind: 'from', from: number }
    | { kind: 'between', from: number, to: number }

/**
 * Whether none of the slots can bring the vehicle home or down: the page warns, and says what to do.
 *
 * @param slots the mode of each slot
 * @returns true when no slot is RTL, Land or SmartRTL
 */
export function noEscape(slots: readonly number[]): boolean {
  return !slots.some(mode => ESCAPE_MODES.includes(mode))
}

/**
 * Where a pulse width of the mode channel falls.
 *
 * @param width the pulse width (µs)
 * @returns the slot, 0 to 5
 */
export function slotFor(width: number): number {
  const slot = SLOT_TOPS.findIndex(top => width <= top)

  return slot < 0 ? SLOT_TOPS.length : slot
}

/** Where the mode switch is now: its channel's pulse, and the slot that pulse chooses. */
export interface LiveSlot {
  /** The pulse of the switch's channel (µs). */
  pulse: number
  /** The slot it chooses, 0 to 5. */
  slot: number
}

/**
 * A channel's pulse now.
 *
 * @param channel the channel, 1 based (0 or null: none)
 * @param channels the pulse of each channel now (µs)
 * @returns its pulse, or undefined when there is no such channel
 */
function pulseOf(channel: number | null, channels: readonly number[]): number | undefined {
  return channel === null || channel < 1 ? undefined : channels[channel - 1]
}

/**
 * Whether a pulse is a reading: 800 to 2200 µs, as the Radio page has it.
 *
 * @param pulse the pulse (µs)
 * @returns true if it is
 */
function isReading(pulse: number): boolean {
  return pulse >= MIN_PULSE && pulse <= MAX_PULSE
}

/**
 * Where the mode switch is now, from the live radio channels: nothing when no channel is chosen (0), when the receiver has no
 * such channel, or when its pulse is not a reading.
 *
 * @param channel the channel of the switch (FLTMODE_CH), 1 based
 * @param channels the pulse of each channel now (µs)
 * @returns the pulse and its slot, or null
 */
export function liveSlot(channel: number | null, channels: readonly number[]): LiveSlot | null {
  const pulse = pulseOf(channel, channels)

  return pulse !== undefined && isReading(pulse) ? { pulse, slot: slotFor(pulse) } : null
}

/**
 * The pulse widths a slot answers to.
 *
 * @param slot the slot, 0 to 5
 * @returns the range
 */
export function slotRange(slot: number): SlotRange {
  const to = SLOT_TOPS[slot]
  const before = SLOT_TOPS[slot - 1]
  if (to === undefined) {
    return { kind: 'from', from: (SLOT_TOPS.at(-1) ?? 0) + 1 }
  }

  return before === undefined ? { kind: 'upTo', to } : { kind: 'between', from: before + 1, to }
}

/**
 * Whether a mode has a line of help.
 *
 * @param mode the mode's number
 * @returns true if it does
 */
export function hasHint(mode: number): boolean {
  return HINTED_MODES.includes(mode)
}

/**
 * The channels the mode switch is offered on: 0 (none) and 5 to 15, as ArduCopter lists the values of `FLTMODE_CH`
 * (ArduCopter/Parameters.cpp line 190: "0:Disabled,5:Channel5 ... 15:Channel 15"; channels 1 to 4 are the sticks). The parameter
 * itself is not limited to them: a value it has outside the list is shown as it is, and `parseChannel` takes 0 to 16.
 */
export const CHANNELS: readonly number[] = [0, ...Array.from({ length: 11 }, (_unused, i) => i + 5)]

/**
 * Whether a number is a channel of the receiver the mode switch can be on: a whole number from 0 (none) to 16.
 *
 * @param channel the number
 * @returns true if it is
 */
function isChannel(channel: number): boolean {
  return Number.isInteger(channel) && channel >= 0 && channel <= 16
}

/**
 * The channel as typed.
 *
 * @param text what was typed
 * @returns the channel, or null when it is not one
 */
export function parseChannel(text: string): number | null {
  const channel = Number(text)

  return text.trim() !== '' && isChannel(channel) ? channel : null
}
