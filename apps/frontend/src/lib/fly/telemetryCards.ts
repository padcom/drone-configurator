// What is shared by the parts of the interface that tell the vehicle's telemetry (the top bar, the display, the cards of the
// Fly aside), from a Telemetry alone (no DOM): when a value is too old, and the battery's words. Vue's templates escape the
// text; the words come from the translations and the numbers from the formatters.
import type { Telemetry } from '@/generated/app'
import type { Format } from '@/i18n/useFormat'

/** Looks up a message, with named values (what `useI18n().t` does). */
export type Translate = (key: string, named?: Record<string, unknown>) => string

/** How old a value may be before it is called stale: messages come at 1 Hz or faster, so three missed ones. */
export const STALE_MS = 3000

/**
 * Whether a value that arrived `ageMs` ago is too old to trust.
 *
 * @param ageMs how long ago it arrived
 * @param thresholdMs the age above which it is stale
 * @returns true when it is stale
 */
export function isStale(ageMs: number, thresholdMs = STALE_MS): boolean {
  return ageMs > thresholdMs
}

/**
 * A group of the telemetry, unless it is old: what was reported more than `STALE_MS` ago is not shown as current.
 *
 * @param group the group, when the vehicle sent one
 * @returns it, or undefined when there is none or it is old
 */
export function freshOf<G extends { ageMs: number }>(group: G | undefined): G | undefined {
  return group !== undefined && !isStale(group.ageMs) ? group : undefined
}

/**
 * Whether a group of the telemetry is there and not old.
 *
 * @param group the group, when the vehicle sent one
 * @returns true when it is fresh
 */
export function isFresh<G extends { ageMs: number }>(group: G | undefined): group is G {
  return freshOf(group) !== undefined
}

/** The battery's values: voltage and percent remaining (each absent when unknown), and how old they are when the group came. */
export interface BatteryValues {
  /**
   *
   */
  voltage?: number
  /**
   *
   */
  remaining?: number
  /**
   *
   */
  ageMs?: number
}

/**
 * The battery values: the battery group when the vehicle sent it, else the flat fields.
 *
 * @param t the telemetry
 * @returns voltage and percent remaining, each absent when unknown
 */
export function batteryOf(t: Telemetry): BatteryValues {
  return t.battery ?? { voltage: t.batteryVoltage, remaining: t.batteryRemaining }
}

/** The names of MAVLink's GPS_FIX_TYPE values, in order (the messages are `telemetry.fix.<name>`). */
const FIX_NAMES = ['nogps', 'nofix', 'fix2d', 'fix3d', 'dgps', 'rtkfloat', 'rtkfixed', 'static', 'ppp']

/**
 * The message of a fix type.
 *
 * @param fixType GPS_FIX_TYPE
 * @returns its key (`telemetry.fix.other` for a value with no name)
 */
export function fixKey(fixType: number): string {
  return `telemetry.fix.${FIX_NAMES[fixType] ?? 'other'}`
}

/**
 * The battery's words.
 *
 * @param t the telemetry
 * @param translate looks up a message
 * @param format formats numbers
 * @returns voltage and remaining charge, or a dash (what the vehicle hasn't reported is never a made-up zero)
 */
export function batteryText(t: Telemetry, translate: Translate, format: Format): string {
  const { voltage: volts, remaining } = batteryOf(t)
  if (volts === undefined) {
    return translate('telemetry.missing')
  }
  const voltage = format.number(volts, 2)

  return remaining === undefined
    ? translate('telemetry.value.voltage', { voltage })
    : translate('telemetry.value.voltageAndCharge', { voltage, percent: format.number(remaining) })
}
