// What every command asks before it is offered (the palette's reasons): a connected vehicle, the armed state a command needs (a
// state that is not known is a reason of its own), parameter work under way; and the vehicle as a question names it. One place,
// so that every command says the same thing for the same reason.
import type { Availability, CommandContext, VehicleFacts } from './command'

/**
 * A reason a command may not run, as the palette shows it.
 *
 * @param reasonKey the message that says it
 * @param reasonParams what the message names
 * @returns the availability
 */
export const no = (reasonKey: string, reasonParams?: Record<string, unknown>): Availability => (
  { enabled: false, reasonKey, reasonParams }
)

/**
 * Whether there is a connected vehicle.
 *
 * @param vehicle the vehicle's facts
 * @returns the reason it may not be commanded, or null
 */
export function connectionBlocker(vehicle: VehicleFacts): string | null {
  return vehicle.connection().state === 'connected' ? null : 'palette.reason.notConnected'
}

/**
 * Whether the vehicle is in the state a command needs: known, and armed or disarmed as it says.
 *
 * @param armed what the vehicle's state is (undefined when it is not known)
 * @param needsArmed whether the command needs an armed vehicle
 * @returns the reason it may not run, or null
 */
export function armedBlocker(armed: boolean | undefined, needsArmed: boolean): string | null {
  if (armed === undefined) {
    return 'palette.reason.stateUnknown'
  }
  if (armed === needsArmed) {
    return null
  }

  return needsArmed ? 'palette.reason.notArmed' : 'palette.reason.alreadyArmed'
}

/**
 * Whether parameter work stands in the way.
 *
 * @param vehicle the vehicle's facts
 * @returns the reason, or null
 */
export function workBlocker(vehicle: VehicleFacts): string | null {
  const busy = vehicle.busy()

  return busy === null ? null : `palette.reason.${busy}`
}

/**
 * The vehicle as a question names it.
 *
 * @param ctx the context
 * @returns its name, or an empty string when none is connected
 */
export function namedVehicle(ctx: CommandContext): string {
  const info = ctx.vehicle.connection().vehicle

  return info === undefined ? '' : ctx.say('topBar.vehicleValue', { ...info })
}

/**
 * Whether the vehicle's state is known (a command that is for an armed and a disarmed vehicle alike needs only that).
 *
 * @param ctx the context
 * @returns the reason, or null
 */
export function stateBlocker(ctx: CommandContext): string | null {
  return ctx.vehicle.armed() === undefined ? 'palette.reason.stateUnknown' : null
}

/**
 * Whether the vehicle's state is known and it is armed (guided control is for a vehicle in flight).
 *
 * @param ctx the context
 * @returns the reason, or null
 */
export function flyingBlocker(ctx: CommandContext): string | null {
  return armedBlocker(ctx.vehicle.armed(), true)
}
