// What every page that reads a log of this computer through the backend does the same way (Flights, Replay, Spectrum,
// Analysis): one log is open, a pass over it has phases (reading it, then the page's own), the backend's progress is shown for
// the open log while a pass runs, a Stop of the user's (ABORTED) is not an error, and closing forgets what the pass found. The
// backend reads one log at a time: a page does not start a pass while its own runs, and its Stop names its own log.
import { type Ref, type ShallowRef, ref, shallowRef } from 'vue'
import { type BackendClient, describeError, toBackendError } from '@/backend/client'
import type { LocalLogSummary, LogsLocalProgress } from '@/generated/app'
import { asNumber } from '@/lib/app/wire'

/** The phases every pass has: none, reading the log, and failed. */
export type PassPhase = 'idle' | 'reading' | 'failed'

/** A pass over one log of this computer, with the phases `P` of its page. */
export abstract class LocalLogPass<P extends string> {
  readonly open = ref<string | null>(null)
  readonly phase: Ref<P | PassPhase>
  readonly progress = shallowRef<{ bytes: number, total: number } | null>(null)
  readonly summary = shallowRef<LocalLogSummary | null>(null)
  readonly stopped = ref(false)
  readonly error: ShallowRef<string | null> = shallowRef(null)

  /**
   * Makes the pass, and listens to the backend's progress.
   *
   * @param client the backend
   * @param busyPhases the phases in which a pass runs (`reading` and the page's own)
   */
  constructor(protected readonly client: BackendClient, private readonly busyPhases: readonly (P | PassPhase)[]) {
    this.phase = ref('idle') as Ref<P | PassPhase>
    client.onEvent('logs.local.progress', progress => {
      if (this.counts(progress)) {
        this.progress.value = { bytes: asNumber(progress.bytes), total: asNumber(progress.total) }
      }
    })
  }

  /**
   * Whether a progress event is this page's to show: its open log, while a pass runs.
   *
   * @param progress the event
   * @returns true when it is
   */
  protected counts(progress: LogsLocalProgress): boolean {
    return progress.key === this.open.value && this.busy()
  }

  /**
   * Whether a pass runs.
   *
   * @returns true while it does
   */
  protected busy(): boolean {
    return this.busyPhases.includes(this.phase.value)
  }

  /**
   * Opens a log for a pass: what was open is closed, and the pass begins by reading it. Nothing when a pass runs already.
   *
   * @param key the log
   * @returns false when a pass runs (the backend reads one log at a time)
   */
  protected begin(key: string): boolean {
    if (this.busy()) {
      return false
    }
    this.close()
    this.stopped.value = false
    this.open.value = key
    this.phase.value = 'reading'

    return true
  }

  /**
   * A call for the open log failed: stopping it by hand is not an error (the log is closed, and `stopped` says so); anything
   * else is shown. Nothing for a log that is not the open one any more.
   *
   * @param key the log it was for
   * @param error what it threw
   */
  protected failed(key: string, error: unknown): void {
    if (this.open.value !== key) {
      return
    }
    this.progress.value = null
    this.forgetPartial()

    if (toBackendError(error).code === 'ABORTED') {
      this.close()
      this.stopped.value = true

      return
    }
    this.phase.value = 'failed'
    this.error.value = describeError(error)
  }

  /** What a page forgets of a pass that failed, before it says so (what it had measured so far). */
  protected forgetPartial(): void {
    // (nothing by default)
  }

  /**
   * What a Stop asks the backend: the open log's read.
   *
   * @returns the request
   */
  protected cancelRequest(): { key?: string } {
    return { key: this.open.value ?? '' }
  }

  async cancel(): Promise<void> {
    try {
      await this.client.call('logs.local.cancel', this.cancelRequest())
    } catch (error) {
      this.cancelFailed(error)
    }
  }

  /**
   * A Stop the backend did not take.
   *
   * @param error what it threw
   */
  protected cancelFailed(error: unknown): void {
    this.error.value = describeError(error)
  }

  close(): void {
    this.open.value = null
    this.phase.value = 'idle'
    this.progress.value = null
    this.summary.value = null
    this.reset()
  }

  /** Forgets what the page found of the log that was open. */
  protected abstract reset(): void
}
