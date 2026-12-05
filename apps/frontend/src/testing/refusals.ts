// For the tests of what the vehicle's state stops (refusal.ts): an action pressed then is refused with an error toast, read
// here from the shared queue.
import { useToasts } from '@/composables/toasts'

/**
 * The words of the error toasts that refused an action, oldest first.
 *
 * @returns them
 */
export function refusals(): string[] {
  return useToasts().visible.value.filter(toast => toast.id.startsWith('refused:')).map(toast => toast.text)
}

/** Takes every toast away (the queue is shared by the tests of a file). */
export function clearRefusals(): void {
  for (const toast of [...useToasts().visible.value]) {
    useToasts().dismiss(toast.key)
  }
}
