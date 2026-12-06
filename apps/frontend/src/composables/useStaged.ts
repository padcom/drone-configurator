// Parameter changes collected to be written together: "Add to changes" stages the selected parameter's draft, and "Write N
// and verify" sends them one after the other, each read back, stopping at the first the vehicle does not confirm. A change is
// only done when the vehicle reports the new value; nothing is written until the user asks, after one question for all.
import { type ShallowRef, shallowRef } from 'vue'
import { type BackendClient, describeError } from '@/backend/client'
import { say } from '@/i18n/say'
import { includesGuarded } from '@/lib/logs/loggingSetup'
import { refusalOf, tuneParam } from '@/lib/tune/table'
import { isCalibration } from '@/lib/params/calibrationParams'
import type { Connection, Param, ParamWrite } from '@/generated/app'
import { canonical, notConfirmedText, showNumber, typedValue } from '@/lib/params/paramValue'
import { Generation } from './generation'
import type { ParamsModel } from './useParams'

/** One change collected to be written. */
export interface StagedChange {
  /** The parameter's name. */
  id: string
  /** Its value on the vehicle when the change was added. */
  from: number
  /** The value to write. */
  to: number
  /** What the metadata found unusual about it when it was added (the question says so), if anything. */
  warning?: string
  /** Where it came from: typed by the user (`edit`, the default), or the initial value put back (`reset`). */
  origin?: 'edit' | 'reset'
  /**
   * Set when a Setup page queued it: it is not written while the vehicle is armed, or may be (unknown counts as armed), and the
   * backend refuses it then too. A change from the Parameters screen is not guarded.
   */
  guarded?: boolean
  /**
   * Set when the Tune screen queued it: it MAY be written while the vehicle is armed (the leader's decision Q7), after a hold,
   * but never
   * while the armed state is not known, and only for a parameter of the Tune screen within its limits, here and in the backend.
   */
  tuning?: boolean
}

/** How a staged change went when it was written. */
export interface StagedResult {
  /** The parameter's name. */
  id: string
  /** Whether the vehicle read back what was written, reported another value, or the write failed. */
  outcome: 'verified' | 'changed' | 'failed'
  /** What to tell the user: the value read back, or why not. */
  detail: string
}

/** How values from another page are queued. */
export interface StageOptions {
  /** The page is a Setup page: the changes are refused while the vehicle is armed, or may be, here and in the backend. */
  guarded?: boolean
  /** The page is the Tune screen: its changes may be written while armed (after a hold), not when the state is unknown. */
  tuning?: boolean
}

/** Who queues a change: a Setup page, the Tune screen, or neither. */
type StageHow = Pick<StageOptions, 'guarded' | 'tuning'>

/** What the staged changes need from the rest of the interface. */
export interface StagedDeps {
  /** The link to the backend. */
  client: BackendClient
  /** The parameters (the selected one and its draft, and the list to update after a write). */
  parameters: ParamsModel
  /** Whether a vehicle is connected. */
  isConnected: () => boolean
  /** Asks the user to confirm `question`; the writes go ahead only on true. */
  confirm: (question: string) => Promise<boolean>
  /** Whether the vehicle is armed or may be (unknown counts as armed): logging settings are neither queued nor written then. */
  mayBeArmed?: () => boolean
  /** Whether the vehicle is armed (true), disarmed (false), or its state is not known (undefined): tuning needs it known. */
  armedState?: () => boolean | undefined
  /** Asks the user to confirm `question` with a HOLD (a tuning change while armed); the writes go ahead only on true. */
  confirmHold?: (question: string) => Promise<boolean>
}

/** The staged changes, as refs and actions. */
export interface StagedModel {
  /** The changes, in the order they were added. */
  readonly changes: ShallowRef<StagedChange[]>
  /** Why the last attempt to queue a change was refused (armed or unknown, and a guarded parameter), or null. */
  readonly refused: ShallowRef<string | null>
  /**
   * How each change that was written and not confirmed went, in order. (A change the vehicle read back is done: it leaves the
   * changes, and is counted in `written`.)
   */
  readonly results: ShallowRef<StagedResult[]>
  /** Goes up with every run in which all the changes were read back: how many there were. Null until then. */
  readonly written: ShallowRef<{ count: number } | null>
  /** Goes up each time queued resets were taken out because the vehicle has their value already: how many. Null until then. */
  readonly matched: ShallowRef<{ count: number } | null>
  /** Goes up each time a run left changes out because they were taken out while its question was open: how many. */
  readonly leftOut: ShallowRef<{ count: number } | null>
  /**
   * Takes out the changes whose value the vehicle has now (a download after they were queued, a write by another ground
   * station): there is nothing left to write for them. Not while the changes are being written.
   */
  dropMatching: () => void
  /** How many changes of the last run the vehicle read back (they have left the list): what a run that stopped says it did. */
  readonly readBack: ShallowRef<number>
  /** Whether the writes are under way. */
  readonly writing: ShallowRef<boolean>
  /**
   * Makes the changes follow the draft of the selected parameter: a valid value that differs from the vehicle's is queued (in
   * place of an earlier one for the same parameter), the vehicle's own value takes the change out, and an empty or invalid
   * draft leaves the changes as they are.
   */
  sync: () => void
  /** Takes a change that has not been written out of the list. */
  discard: (id: string) => void
  /**
   * Queues the putting back of parameters to values (their initial ones), each in place of any change queued for it, and the
   * vehicle's own value takes the change out. Nothing is written: the question is asked when the changes are.
   *
   * @returns how many are queued now
   */
  resetTo: (targets: { id: string, to: number }[]) => number
  /**
   * Queues new values chosen on another page (the Logging setup), each in place of any change queued for it; the vehicle's own
   * value takes the change out. Nothing is written: the question is asked when the changes are.
   *
   * @returns how many are queued now
   */
  stage: (targets: { id: string, to: number }[], options?: StageOptions) => number
  /** Forgets every change and result (the session ended, or another vehicle was connected). */
  reset: () => void
  /** Writes the changes that are not written yet, after one question, and stops at the first that is not confirmed. */
  writeAll: () => Promise<void>
  /** The changes that have not been written. */
  pending: () => StagedChange[]
}

/** Whether the vehicle is armed, or its state is not known (which counts as armed): said in the question of a write. */
export type ArmedWord = 'disarmed' | 'armed' | 'unknown'

/**
 * The line that tells a vehicle that may be armed: a change takes effect now. (A tuning change has the hold that says so.)
 *
 * @param changes the changes to write
 * @param state whether the vehicle is armed
 * @returns the line, or none
 */
function armedLine(changes: StagedChange[], state: ArmedWord): string[] {
  const others = changes.some(change => change.tuning !== true)

  return state !== 'disarmed' && others ? [say(`question.${state}`)] : []
}

/**
 * The line for a hover throttle that is changed by more than a quarter of what it is: the throttle feed-forward changes at once.
 *
 * @param changes the changes to write
 * @returns the line, or none
 */
function hoverStepLine(changes: StagedChange[]): string[] {
  const steps = changes.filter(change => change.id === 'MOT_THST_HOVER' && change.from > 0)
  // (a tolerance: 0.3 to 0.375 is exactly a quarter, and 0.375 - 0.3 is 0.07500000000000001 in doubles)
  const big = steps.some(change => Math.abs(change.to - change.from) > change.from / 4 + 1e-9)

  return big ? [say('question.hoverStep')] : []
}

/**
 * What the user is asked before the changes are written: how many, then a line for each change with the value it has and the
 * value it is given (this question is the gate: what is queued, "1500 → 1" included, is said here), and what the metadata finds
 * unusual about it.
 *
 * @param changes the changes to write
 * @param state whether the vehicle is armed, or its state is not known (the question then says that changes take effect now)
 * @returns the question, one line for the sentence and one for each change
 */
export function questionFor(changes: StagedChange[], state: ArmedWord = 'disarmed'): string {
  const values = (change: StagedChange) => `${showNumber(change.from)} → ${showNumber(change.to)}`
  const lines = changes.map(change => `${change.id} ${values(change)}${change.warning ? ` (${change.warning})` : ''}`)
  // Said at the top, where a long list that scrolls does not hide it.
  const note = changes.some(change => isCalibration(change.id)) ? [say('params.initial.includesCalibration')] : []
  const sentence = say('question.write', { count: changes.length }, changes.length)

  return [sentence, ...armedLine(changes, state), ...hoverStepLine(changes), ...note, ...lines].join('\n')
}

/**
 * Whether the connection went from one session to another, so that what was staged belongs to a vehicle that is gone: the
 * link was ended (disconnected), or a link came up that is not the same vehicle coming back (`connected` without `resumed`).
 * A link that is lost and brought back to the same vehicle keeps the changes.
 *
 * @param next the connection now
 * @param before the connection before
 * @returns true when the staged changes are to be forgotten
 */
export function endsSession(next: Connection, before: Connection): boolean {
  if (next.state === before.state) {
    return false
  }

  return next.state === 'disconnected' || (next.state === 'connected' && next.resumed !== true)
}

/**
 * What `params.write` is sent for a change: a change from a Setup page is marked `guarded`, and the backend refuses it too while
 * the vehicle is armed or not known to be disarmed.
 *
 * @param param the parameter
 * @param change the change
 * @returns the request
 */
function writeOf(param: Param, change: StagedChange): ParamWrite {
  const { id, kind, type } = param

  const how = { ...change.guarded ? { guarded: true } : {}, ...change.tuning ? { tuning: true } : {} }

  return { id, kind, type, value: change.to, ...how }
}

/**
 * A change as a Setup page or another page queues it.
 *
 * @param id the parameter
 * @param from the value on the vehicle
 * @param to the value to write
 * @param how who queues it: a Setup page (`guarded`), the Tune screen (`tuning`), or neither
 * @returns the change
 */
function changeOf(id: string, from: number, to: number, how: Pick<StageOptions, 'guarded' | 'tuning'>): StagedChange {
  return { id, from, to, ...how.guarded === true ? { guarded: true } : {}, ...how.tuning === true ? { tuning: true } : {} }
}

/**
 * Why a value is not queued for the Tune screen: it is outside the limits of ArduPilot's table (negative, above its most, not a
 * number).
 *
 * @param id the parameter
 * @param value the value
 * @param armed whether the vehicle is armed (then the least of the table is a limit too)
 * @returns the words, or null when it is within them
 */
function limitMessage(id: string, value: number, armed: boolean): string | null {
  const refusal = refusalOf(id, value, armed)

  return refusal === null ? null : say(`staged.tuning.${refusal}`, { id, value: showNumber(value), min: tuneParam(id)?.min ?? 0 })
}

/** The staged changes. */
class Staged implements StagedModel {
  readonly changes = shallowRef<StagedChange[]>([])
  readonly refused = shallowRef<string | null>(null)
  readonly results = shallowRef<StagedResult[]>([])
  readonly written = shallowRef<{ count: number } | null>(null)
  readonly matched = shallowRef<{ count: number } | null>(null)
  readonly leftOut = shallowRef<{ count: number } | null>(null)
  /** How many changes of the run under way were taken out while its question was open, and so are left out of it. */
  private skipped = 0
  /** Whether the vehicle was armed when the question of the run was asked (a tuning change then had the hold). */
  private askedArmed = false
  readonly writing = shallowRef(false)
  readonly readBack = shallowRef(0)
  /** Goes up when the changes are forgotten, so that a run that was under way knows it is over. */
  private readonly generation = new Generation()
  /** Gives back the lock the run holds, while it holds it. */
  private release: (() => void) | null = null

  /**
   * Makes the staged changes.
   *
   * @param deps the client and the rest of the interface
   */
  constructor(private readonly deps: StagedDeps) {}

  pending(): StagedChange[] {
    return this.changes.value
  }

  /**
   * The draft of the selected parameter, if it is a value (not empty, not an error): what the changes follow.
   *
   * @returns the parameter and the value typed for it, or null
   */
  private draftOf(): { param: Param, value: number } | null {
    const { parameters } = this.deps
    const param = parameters.selectedParam()
    const text = parameters.draft.value.trim()
    const usable = [param !== null, text !== '', parameters.draftError.value === null].every(Boolean)

    // The number the vehicle would hold for what was typed (a whole number for an integer, the float nearest for a REAL32).
    return usable && param ? { param, value: typedValue(param, text) } : null
  }

  /**
   * The change for the draft, with what the metadata finds unusual about it, if anything.
   *
   * @param param the selected parameter
   * @param to the value to write
   * @returns the change
   */
  private changeFor(param: Param, to: number): StagedChange {
    // Read again now: the metadata may have been loaded or replaced since the draft was typed.
    const warning = this.deps.parameters.refreshWarning()

    return warning ? { id: param.id, from: param.value, to, warning } : { id: param.id, from: param.value, to }
  }

  /**
   * Queues the value (in place of an earlier change for the same parameter).
   *
   * @param param the parameter
   * @param to the value to write
   * @param origin `reset` for the initial value put back (it has no warning of the draft to carry), else `edit`
   * @returns false when the parameter is refused (the vehicle may be armed)
   */
  private queue(param: Param, to: number, origin: 'edit' | 'reset' = 'edit'): boolean {
    if (this.refuses(param.id)) {
      return false
    }
    const kept = this.changes.value.filter(change => change.id !== param.id)
    const queued: StagedChange = origin === 'reset' ? { id: param.id, from: param.value, to, origin } : this.changeFor(param, to)
    this.changes.value = [...kept, queued]
    // The words about the rows that stay (why one was not confirmed) stay with them; the rest go.
    this.results.value = this.results.value.filter(result => kept.some(change => change.id === result.id))

    return true
  }

  /**
   * Whether a parameter is refused while the vehicle is armed, or may be: it is not queued (by any path: an edit, a reset, a
   * value from another page), and the reason is kept for the page to say.
   *
   * @param id the parameter
   * @param how who queues it: a Setup page (refused armed whatever the parameter is), or the Tune screen (refused only when
   * unknown)
   * @returns true if it is refused
   */
  private refuses(id: string, how: StageHow = {}): boolean {
    const message = this.armedMessage(id, how)
    if (message === null) {
      return false
    }
    this.refused.value = message

    return true
  }

  /**
   * Why a parameter is not queued now because the vehicle may be armed: a Setup page's change, or a logging or notch parameter.
   *
   * @param id the parameter
   * @param how who queues it
   * @returns the words, or null when it may be queued
   */
  private armedMessage(id: string, how: StageHow): string | null {
    if (how.tuning === true) {
      // The Tune screen's changes are for a vehicle in flight too: only a state that is not known stops them.
      return this.stateUnknown() ? say('staged.tuning.unknown') : null
    }

    return this.mayBeArmed() ? this.armedSetupMessage(id, how) : null
  }

  /**
   * Why a parameter is not queued from a page that is not the Tune screen while the vehicle may be armed.
   *
   * @param id the parameter
   * @param how who queues it
   * @returns the words, or null when it may be queued
   */
  private armedSetupMessage(id: string, how: StageHow): string | null {
    if (how.guarded === true) {
      return say('staged.armedSetup')
    }

    return includesGuarded([id]) ? say('staged.armedGuarded') : null
  }

  /**
   * Whether the vehicle's armed state is not known (no recent heartbeat, or nobody to ask): a tuning change is not queued or
   * written then.
   *
   * @returns true if it is not known
   */
  private stateUnknown(): boolean {
    return this.deps.armedState?.() === undefined
  }

  /**
   * Whether the vehicle is armed or may be (unknown counts as armed).
   *
   * @returns true if it may be
   */
  private mayBeArmed(): boolean {
    return this.deps.mayBeArmed?.() ?? false
  }

  /**
   * Puts one parameter back to a value: queued in place of any change for it, or the change taken out when the vehicle has the
   * value already.
   *
   * @param id the parameter
   * @param to the value
   * @returns true if a change is queued now
   */
  private resetOne(id: string, to: number): boolean {
    const param = this.deps.parameters.params.value.find(candidate => candidate.id === id)

    return param ? this.putBack(param, to) : false
  }

  /**
   * Queues the value for a parameter (or takes its change out when it has the value), and the Value field of the selected
   * parameter says what will be written for it.
   *
   * @param param the parameter
   * @param to the value
   * @returns true if a change is queued now
   */
  private putBack(param: Param, to: number): boolean {
    const value = canonical(param, to)
    if (Object.is(value, canonical(param, param.value))) {
      this.discard(param.id)
      this.showValue(param, value)

      return false
    }
    const queued = this.queue(param, value, 'reset')
    if (queued) {
      this.showValue(param, value)
    }

    return queued
  }

  /**
   * The Value field of the selected parameter says what will be written for it.
   *
   * @param param the parameter
   * @param value the value
   */
  private showValue(param: Param, value: number): void {
    const { parameters } = this.deps
    if (parameters.selectedParam()?.id === param.id) {
      parameters.editDraft(showNumber(value))
    }
  }

  dropMatching(): void {
    if (this.writing.value) {
      return
    }
    const now = new Map(this.deps.parameters.params.value.map(param => [param.id, canonical(param, param.value)]))
    const gone = this.changes.value.filter(change => now.get(change.id) === change.to)
    if (gone.length === 0) {
      return
    }
    this.changes.value = this.changes.value.filter(change => !gone.includes(change))
    this.results.value = this.results.value.filter(result => this.changes.value.some(change => change.id === result.id))
    const resets = gone.filter(change => change.origin === 'reset').length
    if (resets > 0) {
      this.matched.value = { count: resets }
    }
  }

  resetTo(targets: { id: string, to: number }[]): number {
    this.refused.value = null

    return this.writing.value ? 0 : targets.filter(({ id, to }) => this.resetOne(id, to)).length
  }

  stage(targets: { id: string, to: number }[], options: StageOptions = {}): number {
    this.refused.value = null
    const how: StageHow = { guarded: options.guarded === true, tuning: options.tuning === true }

    return this.writing.value ? 0 : targets.filter(({ id, to }) => this.stageOne(id, to, how)).length
  }

  /**
   * Whether the vehicle can be given a value exactly: it takes a parameter over MAVLink as a 32-bit float, which holds every
   * integer up to 2^24 and above that only some. A value it cannot hold is refused here, not at the write.
   *
   * @param param the parameter
   * @param value the value
   * @returns false for a whole-number parameter and a number a float cannot hold
   */
  private writable(param: Param, value: number): boolean {
    return param.kind !== 'int' || Math.fround(value) === value
  }

  /**
   * Whether a value from another page can be queued: the vehicle can be given it exactly, and the parameter is not refused.
   *
   * @param param the parameter
   * @param value the value
   * @param how who queues it
   * @returns true if it can
   */
  private stageable(param: Param, value: number, how: StageHow): boolean {
    return this.writable(param, value) && !this.refuses(param.id, how) && !this.beyondLimits(param.id, value, how)
  }

  /**
   * Whether a value the Tune screen queues is outside the limits of ArduPilot's table (negative, above its most): it is not
   * queued, and
   * the reason is kept for the page to say.
   *
   * @param id the parameter
   * @param value the value
   * @param how who queues it
   * @returns true if it is refused
   */
  private beyondLimits(id: string, value: number, how: StageHow): boolean {
    const message = how.tuning === true ? limitMessage(id, value, this.deps.armedState?.() === true) : null
    if (message !== null) {
      this.refused.value = message
    }

    return message !== null
  }

  /**
   * Queues one value (an edit, as if typed), or takes the change out when the vehicle has the value already.
   *
   * @param id the parameter
   * @param to the value
   * @param how who queues it: a Setup page (marked: not written while the vehicle may be armed), the Tune screen (marked: it may
   * be written armed, after a hold), or neither
   * @returns true if a change is queued now
   */
  private stageOne(id: string, to: number, how: StageHow): boolean {
    const param = this.deps.parameters.params.value.find(candidate => candidate.id === id)
    if (!param) {
      return false
    }
    const value = canonical(param, to)
    if (Object.is(value, canonical(param, param.value))) {
      this.discard(id)

      return false
    }
    if (!this.stageable(param, value, how)) {
      return false
    }
    this.put(changeOf(id, param.value, value, how))

    return true
  }

  /**
   * Puts a change in the list, in place of any change for the same parameter. (Not `queue`: that carries the warning of the
   * selected parameter's draft, which is another parameter's.)
   *
   * @param change the change
   */
  private put(change: StagedChange): void {
    const kept = this.changes.value.filter(staged => staged.id !== change.id)
    this.changes.value = [...kept, change]
    this.results.value = this.results.value.filter(result => kept.some(staged => staged.id === result.id))
  }

  sync(): void {
    const draft = this.draftOf()
    if (!draft || this.writing.value) {
      return
    }
    this.syncDraft(draft)
  }

  /**
   * Makes the changes follow a draft: the vehicle's own value takes the change out, any other is queued.
   *
   * @param draft the parameter and the value typed for it
   * @param draft.param the parameter
   * @param draft.value the value
   */
  private syncDraft(draft: { param: Param, value: number }): void {
    this.refused.value = null

    if (draft.value === canonical(draft.param, draft.param.value)) {
      this.discard(draft.param.id)
    } else if (this.queue(draft.param, draft.value)) {
      // The field shows the number that will be written (3 for a typed 2.6 of an integer, 0.1 for a float typed as 0.1000000001).
      this.deps.parameters.editDraft(showNumber(draft.value))
    }
  }

  reset(): void {
    // A run that is under way is over: it writes no more, adds no late result, and gives the lock back at once. (The lock is
    // free while a write that was already sent may still be answering: its answer is dropped, and the next session starts
    // by listing the parameters again.)
    this.generation.next()
    this.release?.()
    this.release = null
    this.writing.value = false
    this.changes.value = []
    this.refused.value = null
    this.results.value = []
    this.written.value = null
    this.matched.value = null
    this.leftOut.value = null
    this.readBack.value = 0
    // The Value field does not keep a value that was queued for a vehicle that is gone.
    const param = this.deps.parameters.selectedParam()
    if (param) {
      this.deps.parameters.editDraft(showNumber(param.value))
    }
  }

  discard(id: string): void {
    if (this.writing.value) {
      return
    }
    this.changes.value = this.changes.value.filter(change => change.id !== id)
    // The Value field of that parameter goes back to what the vehicle has, as it no longer says what will be written.
    const { parameters } = this.deps
    const param = parameters.selectedParam()
    if (param?.id === id) {
      parameters.editDraft(showNumber(param.value))
    }
  }

  /**
   * Writes one change and says how it went.
   *
   * @param change the change
   * @returns how it went
   */
  private async writeOne(change: StagedChange): Promise<StagedResult> {
    const param: Param | undefined = this.deps.parameters.params.value.find(candidate => candidate.id === change.id)
    if (!param) {
      return { id: change.id, outcome: 'failed', detail: say('problem.notOnVehicle') }
    }
    try {
      const { id } = param
      const result = await this.deps.client.call('params.write', writeOf(param, change))
      this.deps.parameters.replace(result.param)

      return result.verified
        ? { id, outcome: 'verified', detail: showNumber(result.param.value) }
        : { id, outcome: 'changed', detail: notConfirmedText(result.param.value, change.to) }
    } catch (error) {
      return { id: change.id, outcome: 'failed', detail: describeError(error) }
    }
  }

  /**
   * Writes the changes one after the other, until one is not confirmed.
   *
   * @param changes the changes still to write
   * @param current whether it is still current: the run these belong to
   */
  private async writeFrom(changes: StagedChange[], current: () => boolean): Promise<void> {
    const [change, ...rest] = changes
    if (change === undefined || !current()) {
      return
    }
    if (this.changes.value.some(staged => staged.id === change.id)) {
      await this.writeStaged(change, rest, current)
    } else {
      // Taken out while the question was open (the vehicle has its value now): left out, and the run goes on with the rest.
      this.skipped += 1
      await this.writeFrom(rest, current)
    }
  }

  /**
   * Writes one change, and goes on with the rest when the vehicle read it back.
   *
   * @param change the change
   * @param rest the changes after it
   * @param current whether it is still current: the run these belong to
   */
  private async writeStaged(change: StagedChange, rest: StagedChange[], current: () => boolean): Promise<void> {
    const result = await this.writeOne(change)
    if (!current()) {
      return
    }
    if (result.outcome === 'verified') {
      // Done: it leaves the list, and the next one is written.
      this.changes.value = this.changes.value.filter(staged => staged.id !== change.id)
      this.readBack.value += 1
      await this.writeFrom(rest, current)
    } else {
      this.results.value = [...this.results.value, result]
    }
  }

  /**
   * Whether the writes can start now: there are changes, a vehicle is connected, and nothing is being written.
   *
   * @param todo the changes not written yet
   * @returns true if they can
   */
  private startable(todo: StagedChange[]): boolean {
    // Not while the list is being downloaded: the values in it, and the initial ones taken from it, would be half and half.
    // (A download is not started while the changes are written either: ParamsModel.refresh.)
    return todo.length > 0 && this.isIdle() && this.deps.isConnected() && !this.refusesChanges(todo)
  }

  /**
   * Whether nothing is being written and the list is not being downloaded.
   *
   * @returns true if neither
   */
  private isIdle(): boolean {
    return !this.writing.value && this.deps.parameters.list.value !== 'loading'
  }

  /**
   * Whether these changes include logging settings while the vehicle may be armed.
   *
   * @param todo the changes
   * @returns true if they are refused
   */
  private refusesChanges(todo: StagedChange[]): boolean {
    const setup = todo.some(change => change.guarded === true)
    // A change the Tune screen queued is judged by its own rules (the limits, and whether the parameter takes effect armed): the
    // notch's centre, bandwidth and attenuation are written in flight from there, and from nowhere else.
    const others = todo.filter(change => change.tuning !== true).map(change => change.id)

    return this.refusesLogging(others) || (setup && this.mayBeArmed()) || this.refusesTuning(todo)
  }

  /**
   * Whether these changes include a tuning one while the vehicle's state is not known: not written (it may be armed, and then the
   * hold that was asked for was not the question that fits; and the backend refuses it too).
   *
   * @param todo the changes
   * @returns true if they are refused
   */
  private refusesTuning(todo: StagedChange[]): boolean {
    const tuning = todo.filter(change => change.tuning === true)
    const armed = this.deps.armedState?.() === true

    return tuning.length > 0 && (this.stateUnknown() || tuning.some(change => refusalOf(change.id, change.to, armed) !== null))
  }

  /**
   * Whether logging settings are among `ids` while the vehicle is armed, or may be (its state is not known): they are never
   * queued or written then. This is the rule itself; the buttons only show it.
   *
   * @param ids the parameters
   * @returns true if they are refused
   */
  private refusesLogging(ids: readonly string[]): boolean {
    return includesGuarded(ids) && this.mayBeArmed()
  }

  /**
   * The changes with the value each parameter has now as the one it goes from: the question is made when it is asked, from
   * what the vehicle has, not from what it had when the change was queued (another ground station, or a download, may have
   * changed it).
   *
   * @param todo the changes to write
   * @returns the same changes, with the current `from`
   */
  private withCurrentValues(todo: StagedChange[]): StagedChange[] {
    const now = new Map(this.deps.parameters.params.value.map(param => [param.id, param.value]))

    return todo.map(change => ({ ...change, from: now.get(change.id) ?? change.from }))
  }

  /**
   * Whether the writes go ahead after the question: the user said yes, the changes were not forgotten meanwhile, and the vehicle
   * did not arm (logging settings only).
   *
   * @param yes the user's answer
   * @param current whether it is still current: the run the question was asked in
   * @param todo the changes
   * @returns true to write
   */
  private stillYes(yes: boolean, current: () => boolean, todo: StagedChange[]): boolean {
    return yes && current() && !this.refusesChanges(todo) && !this.armedSinceAsked(todo)
  }

  /**
   * Whether tuning changes would be written to a vehicle that armed while the single question (the disarmed one) was open: they
   * need
   * the hold, so the question is asked again.
   *
   * @param todo the changes
   * @returns true if the vehicle is armed now and was not when the question was asked
   */
  private armedSinceAsked(todo: StagedChange[]): boolean {
    return todo.some(change => change.tuning === true) && this.deps.armedState?.() === true && !this.askedArmed
  }

  /**
   * What the question says of the vehicle's armed state: armed, not known, or (also when nobody can say) disarmed.
   *
   * @returns the state
   */
  private armedWord(): ArmedWord {
    const { armedState } = this.deps
    if (armedState === undefined) {
      return 'disarmed'
    }

    return armedState() === undefined ? 'unknown' : (armedState() ? 'armed' : 'disarmed')
  }

  /**
   * Asks the question before the writes: the single question, or, for tuning changes while the vehicle is ARMED, a HOLD that says
   * the changes apply in flight (and nothing is written when there is no way to hold: the answer is no).
   *
   * @param todo the changes, with the values the vehicle has now
   * @returns whether the user said yes
   */
  private ask(todo: StagedChange[]): Promise<boolean> {
    const question = questionFor(todo, this.armedWord())
    this.askedArmed = this.deps.armedState?.() === true

    return todo.some(change => change.tuning === true) && this.askedArmed ? this.hold(question) : this.deps.confirm(question)
  }

  /**
   * Asks the HOLD of a tuning write to a vehicle that is armed; with no way to hold, the answer is no.
   *
   * @param question the question of the write
   * @returns whether the user held to confirm
   */
  private hold(question: string): Promise<boolean> {
    const { confirmHold } = this.deps

    return confirmHold === undefined ? Promise.resolve(false) : confirmHold([say('staged.tuning.armed'), question].join('\n'))
  }

  async writeAll(): Promise<void> {
    const todo = this.pending()
    if (!this.startable(todo)) {
      return
    }
    const current = this.generation.mark()
    // The lock is taken after the answer: the question is a modal dialog, and a button turned off behind it would lose the
    // focus that the dialog gives back.
    const yes = await this.ask(this.withCurrentValues(todo))
    // The vehicle may have armed while the question was open.
    if (this.stillYes(yes, current, todo)) {
      await this.writeLocked(todo, current)
    } else {
      this.sayWhyNot(yes, todo)
    }
  }

  /**
   * The user said yes and nothing is written, because tuning changes are now refused (the vehicle armed or lost its state while
   * the question was open: a value is outside what is allowed for it, or its state is not known): the page is told.
   *
   * @param yes the user's answer
   * @param todo the changes
   */
  private sayWhyNot(yes: boolean, todo: StagedChange[]): void {
    if (yes && this.refusesTuning(todo)) {
      this.refused.value = say('staged.tuning.changed')
    }
  }

  /**
   * Writes while no other write (a single one, a snapshot) is under way, and gives the lock back however it ends.
   *
   * @param todo the changes not written yet
   * @param current whether it is still current: the run
   */
  private async writeLocked(todo: StagedChange[], current: () => boolean): Promise<void> {
    const release = this.deps.parameters.lock.take()
    if (!release) {
      return
    }
    this.release = release

    try {
      await this.writeConfirmed(todo, current)
    } finally {
      release()
    }
  }

  /**
   * Writes the changes the user said yes to. What the vehicle already read back stays read back; the rest is tried again.
   *
   * @param todo the changes not written yet
   * @param current whether it is still current: the run
   */
  private async writeConfirmed(todo: StagedChange[], current: () => boolean): Promise<void> {
    this.writing.value = true
    this.results.value = []
    this.readBack.value = 0
    this.skipped = 0

    try {
      await this.writeFrom(todo, current)
    } finally {
      // After a reset the run is over already, and `writing` may belong to a newer one.
      if (current()) {
        this.writing.value = false
        this.finish(todo.length)
      }
    }
  }

  /**
   * Says that the run is over, if every change of it was read back.
   *
   * @param count how many changes the run had
   */
  private finish(count: number): void {
    if (this.skipped > 0) {
      this.leftOut.value = { count: this.skipped }
    }
    if (this.readBack.value > 0 && this.readBack.value + this.skipped === count) {
      this.written.value = { count: this.readBack.value }
    }
  }
}

/**
 * Makes the staged changes.
 *
 * @param deps the client and the rest of the interface
 * @returns the changes and the actions
 */
export function useStaged(deps: StagedDeps): StagedModel {
  return new Staged(deps)
}
