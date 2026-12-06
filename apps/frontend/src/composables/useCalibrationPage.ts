// What every calibration page does the same way (the accelerometer, the compass, the radio): it shows the calibration that runs
// only when it is of its own kind; a calibration may be asked for when none runs (what the vehicle's state stops is refused with
// a toast when it is asked for); the page reads where the vehicle's calibration stands when it is opened; and leaving it cancels
// its own calibration, so that nothing is left calibrating unseen (the backend ends one when the link is lost).
import { type ComputedRef, computed, onBeforeUnmount, onDeactivated, onMounted } from 'vue'
import { useCalibrationRefusal } from './useCalibrationRefusal'
import { useConfigurator } from './useConfigurator'
import type { CalibrationKind } from '@/generated/app'
import type { CalibrationModel } from './useCalibration'

/** What a calibration page has. */
export interface CalibrationPage {
  /** The calibration. */
  calibration: CalibrationModel
  /** Whether the calibration (running, or the last) is of this page's kind. */
  mine: ComputedRef<boolean>
  /** Whether this page's calibration runs. */
  running: ComputedRef<boolean>
  /** Whether a calibration may be asked for: none runs, and no call is under way. */
  canStart: ComputedRef<boolean>
  /** Refuses a start the vehicle's state stops, with a toast that says why. */
  refuse: () => boolean
}

/**
 * A calibration page of some kinds.
 *
 * @param kinds the kinds that are the page's (the accelerometer page has two: the six positions and the level)
 * @returns what the page has
 */
export function useCalibrationPage(kinds: readonly CalibrationKind[]): CalibrationPage {
  const { calibration } = useConfigurator()
  const mine = computed(() => kinds.some(kind => kind === calibration.state.value.kind))
  const running = computed(() => calibration.running.value && mine.value)
  const canStart = computed(() => !calibration.running.value && !calibration.calling.value)
  const leave = (): void => {
    if (running.value) {
      void calibration.cancel()
    }
  }

  onMounted(() => void calibration.refresh())
  onDeactivated(leave)
  onBeforeUnmount(leave)

  return { calibration, mine, running, canStart, refuse: useCalibrationRefusal() }
}
