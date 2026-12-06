// The flight logs on the vehicle: the list, which are selected, the download of the selected ones with each log's progress,
// and the erase. The backend does the work; this keeps what the screen shows, and refuses early what the backend would refuse
// anyway (a download or an erase while the vehicle is armed, or not known to be disarmed, or while a download runs, and an erase
// while any log on the vehicle has no checked copy here: an erase takes every log): the screen says why, and nothing is sent.
// Nothing here downloads on its own: not on connecting.
import { type ComputedRef, type Ref, type ShallowRef, computed, ref, shallowRef } from 'vue'
import { type BackendClient, describeError, toBackendError } from '@/backend/client'
import type { Connection, LogsProgress, Telemetry, VehicleLog, VehicleLogs as Listing } from '@/generated/app'
import { armedNow } from './useArmGrace'
import { say } from '@/i18n/say'
import { Generation } from './generation'
import { type Blocked, blockedBy, notChecked, undownloadedIds } from '@/lib/logs/vehicleLogs'

/** What the logs need from the rest of the interface. */
export interface LogsDeps {
  /** The link to the backend. */
  client: BackendClient
  /** The vehicle's connection. */
  connection: Readonly<Ref<Connection>>
  /** The latest telemetry (the armed state is read from it). */
  telemetry: Readonly<Ref<Telemetry | null>>
  /** How long to wait before asking again when the backend is busy (ms; a second by default). */
  retryMs?: number
  /** Whether the parameter list is being downloaded (the backend is busy with it, and the list of logs waits for it). */
  parametersLoading?: () => boolean
}

/** A backend that is busy when the list is asked for (the parameters are coming) is asked again this often, this many times. */
const LIST_RETRY_MS = 1000
const LIST_RETRIES = 30

/** What the last download or erase came to. */
export type Outcome
  = | { kind: 'downloaded', count: number, stopped: boolean }
    | { kind: 'erased', erased: number }

/** The vehicle's logs, as refs and actions. */
export interface LogsModel {
  /** The logs on the vehicle, as last listed. */
  readonly logs: ShallowRef<VehicleLog[]>
  /** Whether the list has been read since the vehicle was connected. */
  readonly listed: Readonly<Ref<boolean>>
  /** The ids selected for the download. */
  readonly selected: ShallowRef<number[]>
  /** What the download said of each log last. */
  readonly progress: ShallowRef<Record<number, LogsProgress>>
  /** Whether the list is being read. */
  readonly loading: Readonly<Ref<boolean>>
  /** Whether a download is under way. */
  readonly running: Readonly<Ref<boolean>>
  /** Why the logs cannot be downloaded or erased now, or null. */
  readonly blocked: ComputedRef<Blocked>
  /** The backend has no logs to offer (it does not know the methods yet): the screen says so, and has no controls. */
  readonly unavailable: Readonly<Ref<boolean>>
  /** Whether the backend can erase the logs on the vehicle (as last listed). */
  readonly canErase: Readonly<Ref<boolean>>
  /** How the logs were listed: the vehicle's file transfer, or the log protocol (slower, no checksum). */
  readonly source: Readonly<Ref<Listing['source']>>
  /** What the last call that failed said. */
  readonly error: ShallowRef<string | null>
  /** What the last download or erase came to. */
  readonly outcome: ShallowRef<Outcome | null>
  /** Reads the list. */
  refresh: () => Promise<void>
  /** Selects a log, or lets it go. */
  toggle: (id: number) => void
  /** Selects every log that is not downloaded yet. */
  selectNew: () => void
  /** Selects none. */
  clearSelection: () => void
  /** Downloads the selected logs, one after the other. */
  download: () => Promise<void>
  /** Stops the download; what was fetched is kept. */
  cancel: () => Promise<void>
  /** Erases every log on the vehicle: only when each has a copy here that was checked, and the backend checks again. */
  erase: () => Promise<void>
  /** The vehicle is gone, or another one is there: forgets what was listed, selected and downloaded. */
  reset: () => void
}

/** The vehicle's logs. */
class VehicleLogs implements LogsModel {
  readonly logs = shallowRef<VehicleLog[]>([])
  readonly selected = shallowRef<number[]>([])
  readonly progress = shallowRef<Record<number, LogsProgress>>({})
  readonly error = shallowRef<string | null>(null)
  readonly outcome = shallowRef<Outcome | null>(null)
  readonly listed = ref(false)
  readonly loading = ref(false)
  readonly running = ref(false)
  readonly unavailable = ref(false)
  readonly canErase = ref(false)
  readonly source = ref<Listing['source']>('ftp')
  readonly blocked: ComputedRef<Blocked>
  /** Goes up with every reset: an answer that comes for an earlier vehicle is dropped. */
  private readonly generation = new Generation()
  /** How many reads of the list are under way (of the current vehicle): `loading` is on while there are any. */
  private reading = 0

  /**
   * Makes the model, and listens to the progress the backend reports.
   *
   * @param deps the client, the connection and the telemetry
   */
  constructor(private readonly deps: LogsDeps) {
    this.blocked = computed(() => blockedBy(
      this.deps.connection.value.state === 'connected',
      armedNow(this.deps.telemetry.value),
      this.running.value,
      this.loading.value,
    ))
    deps.client.onEvent('logs.progress', progress => {
      if (this.running.value) {
        this.progress.value = { ...this.progress.value, [progress.id]: progress }
      }
    })
  }

  /**
   * Records a call that failed: a backend that does not know the methods makes the logs unavailable (no error to show), any
   * other failure is the error shown.
   *
   * @param error what the call threw
   * @param quietBusy whether a backend that is busy (BUSY) is left to the caller, who asks again, and not recorded as an error
   * @returns `busy` for that, else `failed`
   */
  private failed(error: unknown, quietBusy = false): 'failed' | 'busy' {
    const { code } = toBackendError(error)
    if (quietBusy && code === 'BUSY') {
      return 'busy'
    }
    this.record(code, error)

    return 'failed'
  }

  /**
   * Notes a failure: the logs are unavailable (a backend that does not know the methods), or the error is shown.
   *
   * @param code its code
   * @param error what the call threw
   */
  private record(code: string, error: unknown): void {
    if (code === 'UNKNOWN_METHOD') {
      this.unavailable.value = true
    } else {
      this.error.value = describeError(error)
    }
  }

  /**
   * Makes a call for this vehicle: what it answers is used only if the vehicle is still the one it was asked about, and a
   * failure is recorded the same way.
   *
   * @param call makes the call
   * @param apply uses the answer
   * @param quietBusy whether a backend that is busy (BUSY) is told to the caller, who asks again, and not recorded as an error
   * @returns how it went: `stale` when another vehicle has taken the place, and nothing was used or recorded
   */
  private async attempt<T>(
    call: () => Promise<T>,
    apply: (answer: T) => void,
    quietBusy: boolean,
  ): Promise<'ok' | 'failed' | 'busy' | 'stale'> {
    const current = this.generation.mark()
    let answer: T

    try {
      answer = await call()
    } catch (error) {
      if (!current()) {
        return 'stale'
      }

      return this.failed(error, quietBusy)
    }

    if (!current()) {
      return 'stale'
    }
    apply(answer)

    return 'ok'
  }

  async refresh(): Promise<void> {
    // What this read does it does only for the vehicle it began with: after a reset (a disconnect, another vehicle) it stops
    // quietly, with no more asking and no error for the next vehicle.
    const current = this.generation.mark()
    this.reading += 1
    this.loading.value = true
    await this.listFrom(current, 0)

    if (current()) {
      this.reading -= 1
      this.loading.value = this.reading > 0
    }
  }

  /**
   * Whether a backend that was busy is worth asking again: while the parameter list is still coming (the file transfer does one
   * thing at a time, and the page asks right after connecting), and in any case once more (it may have just finished).
   *
   * @param tried how many times it was busy already
   * @returns true to ask again
   */
  private worthAsking(tried: number): boolean {
    return tried < LIST_RETRIES && (this.parametersComing() || tried < 1)
  }

  /**
   * Whether the parameter list is being downloaded (not known: yes, so that the cap alone bounds the asking).
   *
   * @returns true while it is
   */
  private parametersComing(): boolean {
    return this.deps.parametersLoading?.() ?? true
  }

  /**
   * Reads the list. A backend that is busy is asked again after a moment, without an error on the screen, for as long as it is
   * worth it; then the error is shown, in words.
   *
   * @param current whether it is still current: the vehicle this read began with
   * @param tried how many times it was busy already
   */
  private async listFrom(current: () => boolean, tried: number): Promise<void> {
    const how = await this.attempt(() => this.deps.client.call('logs.vehicle.list', null), ({ logs, canErase, source }) => {
      this.logs.value = logs
      this.canErase.value = canErase
      this.source.value = source
      this.selected.value = this.pickable()
      this.listed.value = true
      this.error.value = null
    }, true)
    if (how === 'busy' && current()) {
      await this.busyThen(current, tried)
    }
  }

  /**
   * The backend was busy: ask again after a moment if that is worth it and the vehicle is still the same, else say so in words.
   *
   * @param current whether it is still current: the vehicle this read began with
   * @param tried how many times it was busy already
   */
  private async busyThen(current: () => boolean, tried: number): Promise<void> {
    if (!this.worthAsking(tried)) {
      this.error.value = say('logs.vehicle.busy')

      return
    }
    await new Promise<void>(resolve => {
      setTimeout(resolve, this.deps.retryMs ?? LIST_RETRY_MS)
    })

    if (current()) {
      await this.listFrom(current, tried + 1)
    }
  }

  toggle(id: number): void {
    this.selected.value = this.selected.value.includes(id)
      ? this.selected.value.filter(selected => selected !== id)
      : [...this.selected.value, id]
  }

  selectNew(): void {
    this.selected.value = undownloadedIds(this.logs.value)
  }

  clearSelection(): void {
    this.selected.value = []
  }

  /**
   * The selected logs that are still to be downloaded.
   *
   * @returns their ids
   */
  private pickable(): number[] {
    const wanted = undownloadedIds(this.logs.value)

    return this.selected.value.filter(id => wanted.includes(id))
  }

  /**
   * Whether a download of these logs may begin.
   *
   * @param ids the logs to fetch
   * @returns true when there are some and nothing blocks it
   */
  private ready(ids: number[]): boolean {
    return this.blocked.value === null && ids.length > 0
  }

  async download(): Promise<void> {
    const ids = this.pickable()
    if (!this.ready(ids)) {
      return
    }
    this.progress.value = {}
    this.outcome.value = null
    this.running.value = true
    // Why the backend stopped a download (a log that failed its check, the vehicle arming), in its words.
    let reported: string | null = null
    const how = await this.attempt(() => this.deps.client.call('logs.download', { ids }), done => {
      this.outcome.value = { kind: 'downloaded', count: done.ids.length, stopped: done.stopped }
      reported = done.error ?? null
      this.error.value = reported
      // A download that was stopped leaves no log "downloading" or "queued": the rows say what the list says.
      this.progress.value = done.stopped ? {} : this.progress.value
    }, false)
    if (how === 'stale') {
      return
    }
    const reason = this.ended(how, reported)
    // What came whole is no longer to be downloaded: the list says which, once read again.
    await this.refresh()
    this.keepReason(reason)
  }

  /**
   * Notes that a download is over.
   *
   * @param how how the call went
   * @param reported the reason the backend gave for stopping, if it gave one
   * @returns the reason to keep on the screen: a call that failed (not a stop the backend explained) has its error shown now,
   * and the read of the list that follows would clear it
   */
  private ended(how: 'ok' | 'failed' | 'busy', reported: string | null): string | null {
    this.running.value = false

    if (how === 'failed') {
      this.progress.value = {}

      return this.error.value
    }

    return reported
  }

  /**
   * Reading the list again clears an error; the reason a download stopped stays.
   *
   * @param reported the reason the backend gave, if it gave one
   */
  private keepReason(reported: string | null): void {
    this.error.value = reported ?? this.error.value
  }

  async cancel(): Promise<void> {
    try {
      await this.deps.client.call('logs.cancel', null)
    } catch (error) {
      this.failed(error)
    }
  }

  /**
   * Whether an erase may be sent: an erase takes every log, so there must be one, each with a checked copy here (the backend
   * checks them again), nothing may block it, and the backend must be able to erase.
   *
   * @returns true when it may
   */
  private mayErase(): boolean {
    const { logs } = this

    return this.blocked.value === null && this.canErase.value && logs.value.length > 0 && notChecked(logs.value) === 0
  }

  async erase(): Promise<void> {
    if (!this.mayErase()) {
      return
    }
    await this.attempt(() => this.deps.client.call('logs.erase', null), ({ erased }) => {
      this.outcome.value = { kind: 'erased', erased: erased.length }
      this.error.value = null
      this.progress.value = {}
    }, false)
    await this.refresh()
  }

  reset(): void {
    this.generation.next()
    this.loading.value = false
    this.reading = 0
    this.unavailable.value = false
    this.canErase.value = false
    this.source.value = 'ftp'
    this.logs.value = []
    this.selected.value = []
    this.progress.value = {}
    this.outcome.value = null
    this.error.value = null
    this.listed.value = false
    this.running.value = false
  }
}

/**
 * Makes the vehicle's logs.
 *
 * @param deps the client, the connection and the telemetry
 * @returns the model
 */
export function useVehicleLogs(deps: LogsDeps): LogsModel {
  return new VehicleLogs(deps)
}
