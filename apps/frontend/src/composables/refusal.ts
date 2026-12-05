// What a page does when the vehicle's state stops an action (no vehicle, armed, not known to be disarmed): the control stays
// where it is and can be pressed, and pressing it is refused with an error toast that says why and what to do. The page keeps no
// room for a warning that comes and goes with the vehicle's state (which can be lost for a moment while the backend is busy,
// #562): nothing above a control appears or goes, so nothing moves under the pointer. The backend refuses such an action too.
// What is not the vehicle's state (a download under way, a list being read) still turns a control off, as before.
import { type Toasts, useToasts } from './toasts'

/**
 * Refuses an action when there is a reason not to do it now: an error toast says the reason (the same one again within a moment
 * is one toast with a count).
 *
 * @param reason why the action cannot be done now, in words; null (or empty) when it can
 * @param toasts the queue
 * @returns true when it was refused (the action is not to be done)
 */
export function refused(reason: string | null, toasts: Toasts = useToasts()): boolean {
  if (reason === null || reason === '') {
    return false
  }
  toasts.push({ id: `refused:${reason}`, severity: 'error', text: reason })

  return true
}
