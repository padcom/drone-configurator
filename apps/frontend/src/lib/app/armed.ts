import type { Telemetry } from '@/generated/app'
import { STALE_MS } from '@/lib/fly/telemetryCards'

/** Telemetry older than this (ms) does not say whether the vehicle is armed: it is not known (as any value: `STALE_MS`). */
export const HEARTBEAT_FRESH_MS = STALE_MS

/**
 * Whether the vehicle is armed, as far as the latest telemetry says.
 *
 * @param telemetry the latest telemetry, or null
 * @returns true or false, or undefined when it is not known (no telemetry, or no recent heartbeat); callers treat that as armed
 */
export function armedOf(telemetry: Telemetry | null): boolean | undefined {
  return telemetry !== null && telemetry.heartbeatAgeMs <= HEARTBEAT_FRESH_MS ? telemetry.armed : undefined
}

/**
 * Why the armed state stops an action that needs a vehicle known to be disarmed, as the caller's own reason (not known counts as
 * armed, with a reason of its own), or null when it is known to be disarmed.
 *
 * @param armed whether the vehicle is armed; undefined when that is not known
 * @param reasons the caller's reason for each
 * @param reasons.unknown when the state is not known
 * @param reasons.armed when it is armed
 * @returns the reason, or null
 */
export function disarmedBlock<R>(armed: boolean | undefined, reasons: { unknown: R, armed: R }): R | null {
  if (armed === undefined) {
    return reasons.unknown
  }

  return armed ? reasons.armed : null
}

/** The armed state in words: not known is a state of its own (which counts as armed). */
export type ArmedState = 'armed' | 'disarmed' | 'unknown'

/**
 * The armed state in words.
 *
 * @param armed whether the vehicle is armed; undefined when that is not known
 * @returns the state
 */
export function armedStateOf(armed: boolean | undefined): ArmedState {
  return disarmedBlock(armed, { unknown: 'unknown', armed: 'armed' }) ?? 'disarmed'
}

/** What the vehicle's state stops: no vehicle, a state that is not known, or an armed vehicle. */
export type VehicleBlock = 'offline' | 'unknown' | 'armed'

/**
 * What stops an action that needs a connected vehicle known to be disarmed (CLAUDE.md, "What the vehicle's state stops").
 *
 * @param connected whether a vehicle is connected
 * @param armed whether it is armed; undefined when that is not known
 * @returns the block, the first that applies, or null
 */
export function vehicleBlock(connected: boolean, armed: boolean | undefined): VehicleBlock | null {
  return connected ? disarmedBlock<VehicleBlock>(armed, { unknown: 'unknown', armed: 'armed' }) : 'offline'
}
