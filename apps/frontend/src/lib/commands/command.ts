// The Command pattern for what the user can ask the application to do: go to a screen, reboot the flight controller. A command
// is a small object that knows its own label, whether it may run now (and if not, why), what to ask before it runs, and what it
// does. Nothing here draws anything or knows Vue: the palette (and later the top bar, the F-keys, the menus) only list commands
// and call `CommandRegistry.invoke`, which is the one way a command runs.
import type {
  ArmingResult, ChangeAltitudeAsk, ConnectRequest, Connection, RepositionAsk, SetSpeedAsk, Telemetry, VehicleModes,
} from '@/generated/app'
import type { GuidedPreferences, Place } from '@/lib/fly/guided'
import type { IconName } from '@/lib/ui/icons'
import type { SearchIndex } from '@/lib/params/paramSearch'
import type { ParamFileFormat } from '@/lib/params/paramFile'
import type { SafetyOptions } from '@/lib/app/safety'
import type { ToastInput } from '@/composables/toasts'

/** Whether a command may run now: it may, or it may not, for a reason that is a message of the interface. */
export type Availability
  = | { enabled: true }
    | { enabled: false, reasonKey: string, reasonParams?: Record<string, unknown> }

/** Where the focus can be sent after a command: a place of the application, by name (the command does not touch the page). */
export type FocusTarget = 'restore' | 'main' | 'params.search' | 'params.value' | 'presets.search'

/** What became of an arm: what the vehicle answered, or that the backend would not send it. */
export type ArmAnswer = ArmingResult['result'] | 'not-sent'

/** What a command leaves behind for the caller: where the focus goes (and, for the arm, what it came to). */
export interface CommandOutcome {
  /** For the arm: what the vehicle answered to it (only the arm says). */
  answer?: ArmAnswer
  /**
   * `restore`: back to what had it before the palette opened. `main`: into the screen (the old element may be hidden now; a click
   * on the rail keeps the focus on the rail). `params.search`: the Parameters screen's search box, wherever the command was run
   * from (the same place Ctrl+/ goes to). `params.value`: the value editor of the parameter named in `focusId` (its row when it
   * has no editor).
   */
  focus?: FocusTarget
  /** What `focus` needs to know: the parameter, for `params.value`. */
  focusId?: string
}

/** What the vehicle says to a reboot. */
export interface RebootResult {
  /** `accepted`: it will reboot. `refused`: it did not. `unsupported`: it does not know the command. `no-answer`: silence. */
  result: 'accepted' | 'refused' | 'unsupported' | 'no-answer'
  /** Why, in the vehicle's or the backend's words, when there is more to say. */
  detail?: string
}

/** What a parameter operation in progress is, which a reboot must not cut. */
export type ParameterWork = 'writing' | 'downloading'

/** The vehicle, as the commands see it. */
export interface VehicleFacts {
  /** The connection now: its state, the vehicle's identity. */
  connection(): Connection
  /** Whether the vehicle is armed; undefined when that is not known (no heartbeat for more than 3 s): unknown counts as armed. */
  armed(): boolean | undefined
  /** The parameter operation under way, if any. */
  busy(): ParameterWork | null
  /** Asks the backend to reboot the flight controller. */
  reboot(): Promise<RebootResult>
  /**
   * Arm, disarm, change the flight mode and run the pre-arm checks: each is sent ONCE by the backend, which refuses before
   * sending (the rejection is a BackendError whose code says why: NOT_CONNECTED, STATE_UNKNOWN, ARMED, NOT_ARMED, BUSY,
   * INVALID_VALUE ...) and answers with what the vehicle said. What the vehicle then IS, armed or in a mode, is what its next
   * heartbeat says, never this answer.
   */
  arm(): Promise<ArmingResult>
  /** Disarms (the vehicle refuses a disarm in flight). */
  disarm(): Promise<ArmingResult>
  /** The emergency stop: a forced disarm that works in flight (the motors stop and the vehicle falls). Only the stop sends it. */
  emergencyStop(): Promise<ArmingResult>
  /** Changes the flight mode to the one with this number (of `modes()`). */
  setMode(mode: number): Promise<ArmingResult>
  /** Runs the vehicle's pre-arm checks: it says what fails in its own words. */
  prearm(): Promise<ArmingResult>
  /** Takes off to this many metres above home (an armed vehicle on the ground in GUIDED: else the vehicle refuses). Sent once. */
  takeoff(altitude: number): Promise<ArmingResult>
  /**
   Flies to a place at an altitude, in GUIDED: sent once; the backend refuses before sending what the vehicle must not be
  /** asked.
   */
  reposition(ask: RepositionAsk): Promise<ArmingResult>
  /** Changes the ground speed of the guided mode: sent once. */
  setSpeed(ask: SetSpeedAsk): Promise<ArmingResult>
  /** Goes to another altitude where the vehicle is (it holds there, and cancels what it flew to): sent once. */
  changeAltitude(ask: ChangeAltitudeAsk): Promise<ArmingResult>
  /** Sets home to where the vehicle is (RTL goes there from now on): sent once. */
  setHomeHere(): Promise<ArmingResult>
  /** What the vehicle reports now (the heartbeat's armed state, its GPS, its EKF, its position), or null without a vehicle. */
  telemetry(): Telemetry | null
  /** The reasons the vehicle gave lately why it will not arm (its own words, the last two minutes), the oldest first. */
  recentReasons(): string[]
  /** The modes of the vehicle's kind, or null when they have not been read (they are read when the vehicle connects). */
  modes(): VehicleModes | null
  /** The mode the vehicle is in now, by name, when the telemetry says one. */
  mode(): string | undefined
  /** Ends the session with the vehicle (and the tries to bring a lost link back). */
  disconnect(): void
  /** The last connection that was made, kept in the settings: what one key connects to again (null: none yet). */
  lastConnection(): ConnectRequest | null
  /** Asks the backend to connect. */
  connect(request: ConnectRequest): void
}

/** The vehicle's parameters, as the toolbar's commands see them. */
export interface ParamsFacts {
  /** How many parameters the list has. */
  count(): number
  /** Whether a write (or another job) holds the parameters: a download in the middle of it would mix its values up. */
  busy(): boolean
  /** Downloads the list again. */
  download(): void
  /** The value of one of the vehicle's parameters, or undefined when the list has none by that name. */
  value(id: string): number | undefined
  /** Whether the complete list of the vehicle's parameters is there (the backend's fence rules need it). */
  listComplete(): boolean
  /** Reads the firmware's defaults from the vehicle and compares the parameters with them. */
  compareDefaults(): void
  /** Shows ArduPilot's frame presets on the Parameters screen (#41). */
  framePresets(): void
}

/** The parts of the page that open on a command: the dialogs that are not a screen. */
export interface DialogFacts {
  /** Opens the dialog to connect to a vehicle. */
  showConnect(): void
  /** Opens the command palette, or closes it when it is open; it does not open over another dialog. */
  togglePalette(): void
  /** Opens the help of the keys: every key as it is now, by screen. */
  showKeys(): void
  /** Opens the review before arming (the vehicle's checks and what it says of them). */
  showArmReview(): void
  /** Opens the dialog of a takeoff: the altitude, and the button that goes ahead. */
  showTakeoff(): void
  /** Opens the dialog of a change of altitude: the altitude, and the button that goes ahead. */
  showChangeAltitude(): void
}

/** The vehicle's parameters, as the commands that go to one see them. */
export interface ParameterFacts {
  /** What is searched of the parameters: made once for the list and the metadata (the Parameters screen's own index). */
  searchIndex(): SearchIndex
  /** The names the user has starred. */
  favourites(): ReadonlySet<string>
  /** A parameter's short description from the metadata, or an empty string. */
  describe(id: string): string
  /** Makes the Parameters screen show a parameter: its search cleared, the parameter selected. */
  reveal(id: string): void
}

/** The files the application opens, as the commands that ask for one see them. */
export interface FileFacts {
  /**
   * Opens a parameter metadata file and loads it: the same flow as the Load metadata button (the host's dialog in Pikoc Desktop,
   * a file input in a browser; the result is told in a toast).
   */
  loadMetadata(): void
  /** Saves the parameters as a snapshot file (the host's dialog in Pikoc Desktop, a download in a browser). */
  saveSnapshot(): void
  /** Saves the parameters as one of ArduPilot's plain-text parameter files (`.param`, `.parm`, `.params`), the same way. */
  saveParamFile(format: ParamFileFormat): void
  /** Opens a snapshot or parameter file and loads it for review, the same way as `loadMetadata` does for metadata. */
  loadSnapshot(): void
  /** Opens a snapshot or parameter file, the same way, and compares the parameters with it. */
  compareFile(): void
  /** Lets the user choose a log file (a ground station's recording), imports it and opens it in Flights. */
  openLog(): void
  /** Whether a log is being read or imported (the backend does one read at a time). */
  logBusy(): boolean
}

/** What is known of how the commands have been used: the palette lists the ones run last first. */
export interface UsageFacts {
  /** The ids of the commands run lately, the one run last first. */
  recent(): readonly string[]
}

/** What the user chose about how much to ask before something that changes how the vehicle flies (Settings). */
export interface PreferenceFacts {
  /** What a mode change of an armed vehicle asks: nothing, or a plain confirmation (RTL, Land, Loiter and Brake never ask). */
  modeConfirmation(): 'none' | 'plain'
  /** The highest altitude a takeoff may be asked for, as the user set it (m above home; the vehicle's fence may be lower). */
  takeoffCeiling(): number
  /** What the user chose for guided control: the confirmation of a Go here, the failsafe, the limits and the speed. */
  guided(): GuidedPreferences
}

/** The place the user picked on the map for a Go here. */
export interface GuidedFacts {
  /** The picked place, or none. */
  target(): Place | null
  /** Drops it (it was sent). */
  clearTarget(): void
}

/** The plan on the Plan page, as the commands that edit it see it (offline: none of it goes to a vehicle). */
export interface PlanFacts {
  /** The id of the selected item, or null. */
  selected(): number | null
  /** Whether the plan has as many items as it takes. */
  full(): boolean
  /** Whether the selected item can move one place up (-1) or down (1). */
  canMove(by: -1 | 1): boolean
  /** Whether there is an edit to take back. */
  canUndo(): boolean
  /** Whether there is an edit to do again. */
  canRedo(): boolean
  /** Whether a click on the map adds a waypoint. */
  adding(): boolean
  /** Turns that mode on or off. */
  setAdding(on: boolean): void
  /** Adds an item of a command (MAV_CMD) after the selected one and selects it. */
  add(command: number): void
  /** Adds a copy of the selected item after it. */
  duplicate(): void
  /** Takes the selected item out. */
  remove(): void
  /** Moves the selected item up (-1) or down (1). */
  move(by: -1 | 1): void
  /** Takes the last edit back. */
  undo(): void
  /** Does the edit that was taken back again. */
  redo(): void
}

/** Everything a command may touch: the commands get nothing else, so a test can make a context of a few lines. */
export interface CommandContext {
  /** The plan on the Plan page. */
  plan: PlanFacts
  /** Goes to a route. */
  navigate(path: string): Promise<void>
  /** The route that is shown now. */
  currentPath(): string
  /** The place picked on the map. */
  guided: GuidedFacts
  /** The parameters. */
  parameters: ParameterFacts
  /** The vehicle. */
  vehicle: VehicleFacts
  /** The vehicle's parameters. */
  params: ParamsFacts
  /** The dialogs that open on a command. */
  dialogs: DialogFacts
  /** How the commands have been used. */
  usage: UsageFacts
  /** What the user chose about confirmations. */
  preferences: PreferenceFacts
  /** Files: what a command may ask to be opened. */
  files: FileFacts
  /** Asks the user to confirm (the one route for dangerous actions); false for "no" and for Escape. */
  confirm(options: SafetyOptions): Promise<boolean>
  /** Tells the user something short. */
  toast(input: ToastInput): void
  /** A message of the interface in the language of the page. */
  say(key: string, named?: Record<string, unknown>): string
  /** The language of the page (its code): what labels are sorted by. */
  language(): string
  /** The same message in English, so that a command can be found by its English name in every language. */
  sayEnglish(key: string, named?: Record<string, unknown>): string
}

/** One thing the user can ask for. */
export interface Command {
  /** Unique and stable: `go.parameters`, `vehicle.reboot`. */
  readonly id: string
  /** The message that names it: the palette translates it, there is no text here. */
  readonly labelKey: string
  /** The message for the words on a button, when shorter than the palette's ("Flight data" for "Switch to Flight data"). */
  readonly buttonLabelKey?: string
  /** A name that is not a message and is shown as it is (a parameter's name): shown in place of `labelKey`. */
  readonly label?: string
  /** A line of explanation under the name, shown as it is (a parameter's description). */
  readonly detail?: string
  /** Whether the user has starred what it names (a parameter): the palette marks the row. */
  readonly starred?: boolean
  /** The message that names its group (Navigate, Vehicle). */
  readonly groupKey: string
  /** Messages with more words to find it by: each holds words separated by spaces. */
  readonly keywordKeys?: readonly string[]
  /** The key to show in its row (a plain string, filled from the keymap), when it has one. */
  readonly shortcut?: string
  /** True for a command that does something to the vehicle that must be meant (the reboot): it is never boosted by recent use. */
  readonly dangerous?: boolean
  /** False for a command the palette does not offer in its list (one that is the palette itself); it still runs by its id. */
  readonly listed?: boolean
  /** An icon of the kit's set (lib/ui/icons), for the places that draw one: the rail, a button, a row of the palette. */
  readonly icon?: IconName
  /** The route a command that goes to a place leads to: a control draws a real link with it (middle click, the status bar). */
  readonly href?: string
  /** Whether it may run now, and if not, why. */
  isEnabled(ctx: CommandContext): Availability
  /** Whether it is what the user is in now (the screen that is shown): a control marks it as the current one. */
  isActive?(ctx: CommandContext): boolean
  /** What to ask before it runs; null (or no method) when nothing needs asking. */
  confirmation?(ctx: CommandContext): SafetyOptions | null
  /** Does it. */
  execute(ctx: CommandContext): Promise<CommandOutcome> | CommandOutcome
}

/** A source of commands that are not a fixed list (parameters, later): asked for those that match a query. */
export interface CommandProvider {
  /** Unique among the commands and providers. */
  readonly id: string
  /** The commands for a (non-empty) query. */
  search(query: string, ctx: CommandContext): Command[]
}

/** How a call to `invoke` ended. */
export type InvokeResult
  = | { status: 'done', outcome: CommandOutcome }
    | { status: 'disabled', reasonKey: string, reasonParams?: Record<string, unknown> }
    | { status: 'cancelled' }
    | { status: 'failed', error: unknown }
    | { status: 'unknown' }
