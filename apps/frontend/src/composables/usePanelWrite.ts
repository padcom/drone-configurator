// What a page that writes parameters says about writing: why nothing can be written now, how the last write went in words, and
// whether the Write button is on. The Setup pages' aside and the Tune pages' fixed parts say the same, from one place.
//
// What the vehicle's state stops (no vehicle, armed, not known to be disarmed) does not turn the button off and is not said in
// the page: pressing Write then is refused with an error toast that says why (refusal.ts). What the app is doing (the parameters
// still being read) turns it off, and is said.
import { type ComputedRef, type MaybeRefOrGetter, computed, toValue } from 'vue'
import { useI18n } from 'vue-i18n'
import { outcomeLines } from '@/lib/setup/outcome'
import { refused } from './refusal'
import type { PanelBlock, ParamPanel } from './useParamPanel'

/** What a page says about writing. */
export interface PanelWrite {
  /** Why nothing can be written now, in words, when it is the app's own (the parameters still being read); empty otherwise. */
  readonly reason: ComputedRef<string>
  /** Whether there is a change to write. */
  readonly changed: ComputedRef<boolean>
  /** Whether the Write button is on. */
  readonly writable: ComputedRef<boolean>
  /** The words of the Write button: how many changes, or that there are none. */
  readonly label: ComputedRef<string>
  /** How the last write went, in words (empty before the first, and for a write that is in flight). */
  readonly status: ComputedRef<string>
  /** The lines of a write that stopped (nothing when it went through whole, or none was made). */
  readonly outcome: ComputedRef<string[]>
  /** Writes the changes, unless the vehicle's state stops it (then a toast says why). */
  readonly write: () => void
}

/**
 * Whether a block is the vehicle's state (refused when tried), not the app's (the button is off).
 *
 * @param block the block
 * @returns true if it is
 */
function isVehicleState(block: PanelBlock): boolean {
  return block === 'offline' || block === 'armed' || block === 'unknown'
}

/**
 * What a page that writes some parameters says about writing them.
 *
 * @param source the page's parameters (a getter: a page's props may change)
 * @param hold whether the page has a reason of its own not to write (a pair of values out of order)
 * @returns the words and the state of the Write button
 */
export function usePanelWrite(source: () => ParamPanel, hold?: MaybeRefOrGetter<boolean | undefined>): PanelWrite {
  const { t } = useI18n()
  const reason = computed(() => {
    const { blocked } = source()

    return blocked.value === null || isVehicleState(blocked.value) ? '' : t(`setup.blocked.${blocked.value}`)
  })
  const changed = computed(() => source().dirty.value.length > 0)
  const writable = computed(() => (
    reason.value === '' && changed.value && !source().writing.value && !toValue(hold)
  ))
  const write = (): void => {
    const { blocked } = source()

    if (!refused(isVehicleState(blocked.value) ? t(`setup.blocked.${blocked.value}`) : null)) {
      void source().write()
    }
  }
  const label = computed(() => t(changed.value ? 'setup.write' : 'setup.noChanges'))
  const outcome = computed(() => outcomeLines(source().outcome.value, (part, names) => t(`setup.outcome.${part}`, { names })))
  const status = computed(() => {
    const { state, detail } = source()

    if (state.value === 'written') {
      return t('setup.written')
    }

    return state.value === 'failed' ? t('setup.failed', { why: detail.value }) : ''
  })

  return { reason, changed, writable, label, status, outcome, write }
}
