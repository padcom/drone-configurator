// A calibration that the vehicle's state stops (no vehicle, armed, not known to be disarmed) is refused when it is asked for,
// with an error toast that says why (refusal.ts): the start buttons stay where they are and can be pressed.
import { useI18n } from 'vue-i18n'
import { refused } from './refusal'
import { useConfigurator } from './useConfigurator'

/**
 * What a calibration page asks before it starts one.
 *
 * @returns a check that refuses (with the toast) when no calibration may start now, and says whether it did
 */
export function useCalibrationRefusal(): () => boolean {
  const { t } = useI18n()
  const { calibration } = useConfigurator()

  return () => {
    const why = calibration.blocked.value

    return refused(why === null ? null : t(`setup.calibration.blocked.${why}`))
  }
}
