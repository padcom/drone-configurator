// What every row of the Tune screen says the same way, whatever its control (a slider, a choice, bits): whether it is locked
// (the vehicle is armed and the parameter is read only when it starts), whether its control is off, what the vehicle had at the
// first complete download of the session, and the note about a restart.
import { type ComputedRef, computed } from 'vue'
import { useI18n } from 'vue-i18n'
import type { ParamPanel } from './useParamPanel'
import { useConfigurator } from './useConfigurator'
import { showNumber } from '@/lib/params/paramValue'
import type { TuneParam } from '@/lib/tune/table'

/** A row's props, as the row components have them. */
export interface TuneRowProps {
  /** The table's entry. */
  param: TuneParam
  /** The page's parameters. */
  panel: ParamPanel
  /** The parameters the row writes, when it is more than its own (the same gain of three axes). */
  ids?: readonly string[]
}

/** What a row says. */
export interface TuneRow {
  /** The vehicle is armed and the parameter is read only when it starts: it is not written now. */
  locked: ComputedRef<boolean>
  /** Whether the row's control is off (the panel is blocked, the row is locked, or the vehicle lacks a parameter of it). */
  off: ComputedRef<boolean>
  /** What the vehicle had at the first complete download of the session, in words. */
  was: ComputedRef<string>
  /** That a parameter read at start-up takes effect after a restart ('' for one that takes effect at once). */
  restartNote: ComputedRef<string>
  /** The note of a row with nothing else to say: locked, else the restart note. */
  note: ComputedRef<string>
}

/**
 * What a row of the Tune screen says.
 *
 * @param props the row's props
 * @returns its state and words
 */
export function useTuneRow(props: TuneRowProps): TuneRow {
  const { t } = useI18n()
  const handle = useConfigurator()
  const ids = computed(() => props.ids ?? [props.param.id])
  const locked = computed(() => props.panel.armed.value && !props.param.armedOk)
  const off = computed(() => (
    props.panel.blocked.value !== null || locked.value || ids.value.some(id => props.panel.missing.value.includes(id))
  ))
  const was = computed(() => {
    const initial = handle.parameters.initial.value?.values
    const values = ids.value.map(id => initial?.get(id)).filter((one): one is number => one !== undefined)

    return values.length === 0 ? t('tune.wasNone') : t('tune.was', { value: [...new Set(values.map(showNumber))].join(' / ') })
  })
  const restartNote = computed(() => (props.param.armedOk ? '' : t('tune.filters.afterRestart')))
  const note = computed(() => (locked.value ? t('tune.refused.reboot') : restartNote.value))

  return { locked, off, was, restartNote, note }
}
