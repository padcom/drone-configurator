// The refusals the mock's services give for the vehicle's state, as the backend's `requireDisarmed` (session.pi) gives them:
// a state that is not known counts as armed, with a code of its own.

/** A refusal: the backend's code and its words. */
export type Refusal = [code: string, message: string]

/** The armed state is not known (no recent heartbeat). */
export const STATE_UNKNOWN: Refusal = ['STATE_UNKNOWN', 'the vehicle\'s state is unknown (no heartbeat for 3 s)']

/**
 * Why an action that needs a vehicle known to be disarmed may not go, or null.
 *
 * @param armed the armed state: anything but a boolean when it is not known
 * @param toDo what the words add after "the vehicle is armed" ("disarm it to calibrate"), if anything
 * @returns the refusal, or null
 */
export function disarmedRefusal(armed: unknown, toDo?: string): Refusal | null {
  if (typeof armed !== 'boolean') {
    return STATE_UNKNOWN
  }

  return armed ? ['ARMED', toDo === undefined ? 'the vehicle is armed' : `the vehicle is armed: ${toDo}`] : null
}
