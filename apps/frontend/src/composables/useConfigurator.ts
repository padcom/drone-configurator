// The interface's state and actions, put together: the vehicle link, the parameters, the metadata and the snapshots
// (each a composable that talks to the backend through the client), the last failure, and the question the
// confirmation dialog asks. `fields` gives the components every piece of State as the ref that holds it, so a
// component that reads one field is not woken by the others (docs/frontend-state.md).
import { type ShallowRef, shallowRef, watch } from 'vue'
import { say } from '@/i18n/say'
import { type BackendClient, type Transport, createBackendClient } from '@/backend/client'
import { draftWarning, validateDraft } from '@/lib/params/draft'
import { showNumber } from '@/lib/params/paramValue'
import { legacyLanguage, setLanguage, storageOf } from '@/i18n/i18n'
import type { State } from '@/state/state'
import type { SafetyOptions } from '@/lib/app/safety'
import { type MetadataModel, useMetadata } from './useMetadata'
import { type MetadataDownloadDeps, startMetadataDownload } from './useMetadataDownload'
import { type ParamsDeps, type ParamsModel, useParams } from './useParams'
import { toastSeverity } from '@/lib/fly/messages'
import { useToasts } from './toasts'
import { type MessagesModel, useMessages } from './useMessages'
import { type SettingsModel, useSettings } from './useSettings'
import { type CalibrationModel, useCalibration } from './useCalibration'
import { type MotorTestModel, useMotorTest } from './useMotorTest'
import { type AnalysisModel, useAnalysis } from './useAnalysis'
import { type ForwardingModel, useForwarding } from './useForwarding'
import { type SigningModel, useSigning } from './useSigning'
import { type MapSettingsModel, useMapSettings } from './useMapSettings'
import { type TuningStreamModel, useTuningStream } from './useTuningStream'
import { type LinkStatsModel, useLinkStats } from './useLinkStats'
import { type SerialBridgeModel, useSerialBridge } from './useSerialBridge'
import { type RecordingModel, useRecording } from './useRecording'
import { type SetupModel, useSetup } from './useSetup'
import { type SnapshotsDeps, type SnapshotsModel, useSnapshots } from './useSnapshots'
import { type CompareModel, useCompare } from './useCompare'
import { type FramePresetsModel, useFramePresets } from './useFramePresets'
import { renameSource } from './renameSource'
import { type StagedModel, endsSession, useStaged } from './useStaged'
import { type Vehicle, useVehicle } from './useVehicle'
import { armedNow } from './useArmGrace'
import { type FlightsModel, useFlights } from './useFlights'
import { type BrowserModel, useLogBrowser } from './useLogBrowser'
import { type ReplayModel, useReplay } from './useReplay'
import { type SpectrumModel, useSpectrum } from './useSpectrum'
import { type LogsModel, useVehicleLogs } from './useVehicleLogs'
import { type HousekeepingModel, useHousekeeping } from './useHousekeeping'
import { useAutoDownload } from './useAutoDownload'
import { METADATA_PATH_KEY, readableAtStart } from '@/lib/params/metadataSettings'
import { RETENTION_KEY, SIZE_CAP_KEY, logsPrefsOf } from '@/lib/logs/logsPrefs'
import { type Guard, type Removal, useHousekeepingGuard } from './useHousekeepingGuard'
import type { Connection } from '@/generated/app'

/**
 * Whether a connection is another vehicle than the one before: connected, and not the same vehicle coming back (`resumed`).
 * What is the vehicle's own and outlives a lost link (a calibration's result) goes then.
 *
 * @param connection the connection now
 * @returns true when it is
 */
function isAnotherVehicle(connection: Connection): boolean {
  return connection.state === 'connected' && connection.resumed !== true
}

/**
 * Whether the vehicle that was connected is gone for what is read of it: no vehicle now, or another one (what Setup and the
 * logs read goes with the link, and comes again when the same vehicle comes back).
 *
 * @param connection the connection now
 * @returns true when it is
 */
function isVehicleGone(connection: Connection): boolean {
  return connection.state !== 'connected' || connection.resumed !== true
}

/** One ref per field of the state, each the very ref that the composable holding it changes. */
export type Fields = { [K in keyof State]: ShallowRef<State[K]> }

/** A question waiting for the user's answer. */
export interface Confirmation {
  /** What the user is asked. */
  question: string
  /** How it is asked, when it is not the usual plain confirmation of a write (a command that needs a hold asks its own). */
  options?: SafetyOptions
  /** Settles the pending confirmation. */
  answer: (yes: boolean) => void
}

/** What components get. */
export interface ConfiguratorHandle {
  /** The vehicle link. */
  vehicle: Vehicle
  /** The parameters. */
  parameters: ParamsModel
  /** The parameter metadata. */
  metadata: MetadataModel
  /** The snapshots and their import. */
  snapshots: SnapshotsModel
  /** The comparison of the parameters with a file, a snapshot or the firmware's defaults. */
  compare: CompareModel
  /** ArduPilot's frame presets (#41), whose changes go to the snapshots' review. */
  presets: FramePresetsModel
  /** The settings that survive a restart (the language, the interface's own entries). */
  settings: SettingsModel
  /** The texts the vehicle sends, for the Fly aside, the toasts and the failsafe banner. */
  messages: MessagesModel
  /** The flight logs on the vehicle: listed, downloaded, erased. */
  logs: LogsModel
  /** The removal of old downloaded logs by the user's preferences. */
  housekeeping: HousekeepingModel
  /** The flight logs on this computer: listed, opened, read, charted and reviewed. */
  flights: FlightsModel
  /** The message browser and the export of the open flight log. */
  browser: BrowserModel
  /** The raw IMU batches of a flight log and their spectrum. */
  spectrum: SpectrumModel
  /** A flight log on the map: its track, its events and the tiles' values. */
  replay: ReplayModel
  /** What the Setup pages ask of the vehicle besides parameters: its details and its flight modes. */
  setup: SetupModel
  /** The calibration of the vehicle's sensors (the accelerometer and the compass): its state, and the actions. */
  calibration: CalibrationModel
  /** The motor test of the Motors page: one motor, for as long as a button is held. */
  motorTest: MotorTestModel
  /** The live response of the Tune screen: the actual and the desired roll rate, while the screen is shown. */
  tuning: TuningStreamModel
  /** The step response measured from a log on this computer ("Analyse the last flight"). */
  analysis: AnalysisModel
  /** The map's tile settings, and what the backend says of its tiles and cache. */
  map: MapSettingsModel
  /** The programs the vehicle's MAVLink is forwarded to, and what the backend says each is doing. */
  forwarding: ForwardingModel
  /** Whether the link is signed (MAVLink 2 signing), and the actions that set a key on the vehicle or turn its signing off. */
  signing: SigningModel
  /** The parameter changes collected to be written together. */
  staged: StagedModel
  /** The quality of the link to the vehicle: loss, rates and latency. */
  link: LinkStatsModel
  /** The serial bridge: a port of the vehicle reached through a local TCP port. */
  serialBridge: SerialBridgeModel
  /** The recording of every connection to a tlog: what it is doing, and its preferences. */
  recording: RecordingModel
  /** The state, field by field. */
  fields: Fields
  /** The question the confirmation dialog shows, or null. */
  confirmation: ShallowRef<Confirmation | null>
  /** Asks the user a question that has its own options (a hold, for a command that must not be one click). */
  confirmWith: (options: SafetyOptions) => Promise<boolean>
}

/**
 * Asks the user through the confirmation ref; the promise settles when the dialog answers.
 *
 * @param confirmation the ref the dialog shows
 * @param question what to ask
 * @param options how to ask it, when not as the usual plain confirmation
 * @returns whether the user said yes
 */
function ask(confirmation: ShallowRef<Confirmation | null>, question: string, options?: SafetyOptions): Promise<boolean> {
  // One question at a time: a second one (a double click on Write) replaces the first, which is answered no, not left hanging.
  confirmation.value?.answer(false)

  return new Promise(resolve => {
    const answer = (yes: boolean) => {
      confirmation.value = null
      resolve(yes)
    }
    confirmation.value = { question, options, answer }
  })
}

/** The composables that hold the state. */
type Models = Pick<
  ConfiguratorHandle,
  'vehicle' | 'parameters' | 'metadata' | 'snapshots' | 'settings' | 'messages' | 'logs' | 'housekeeping' | 'flights' | 'browser'
  | 'spectrum' | 'replay' | 'staged'
>

/**
 * The state as the refs that hold it.
 *
 * @param models the composables
 * @param error the last failure
 * @returns one ref per field
 */
function fieldsOf(models: Models, error: ShallowRef<string | null>): Fields {
  const { vehicle, parameters, metadata, snapshots } = models

  return {
    connection: vehicle.connection,
    ports: vehicle.ports,
    notice: vehicle.notice,
    telemetry: vehicle.telemetry,
    params: parameters.params,
    list: parameters.list,
    missing: parameters.missing,
    downloadInfo: parameters.downloadInfo,
    downloadEnded: parameters.downloadEnded,
    paramsFromCache: parameters.fromCache,
    filter: parameters.filter,
    initial: parameters.initial,
    selected: parameters.selected,
    draft: parameters.draft,
    draftError: parameters.draftError,
    draftWarning: parameters.draftWarning,
    metadata: metadata.metadata,
    metadataError: metadata.error,
    metadataLoads: metadata.loads,
    importReview: snapshots.importReview,
    importError: snapshots.importError,
    picked: snapshots.picked,
    applying: snapshots.applying,
    applied: snapshots.applied,
    backup: snapshots.backup,
    error,
  }
}

let current: ConfiguratorHandle | undefined

/** The performance mark of the moment the app is usable (the cold-start budget, #22, ends at it: e2e/budgets.e2e.ts). */
export const USABLE_MARK = 'app-usable'

/**
 * Marks the moment the app is usable, once: the shell is in the page (it is mounted right after the configurator is made) and
 * the backend has answered (the settings are read).
 *
 * @param settings the settings, being read
 */
function markUsable(settings: SettingsModel): void {
  watch(settings.loaded, loaded => {
    if (loaded && performance.getEntriesByName(USABLE_MARK).length === 0) {
      performance.mark(USABLE_MARK)
    }
  }, { immediate: true })
}

/**
 * The settings, started: they follow what the backend announces, and are read (and applied) at once.
 *
 * @param client the link to the backend
 * @returns the settings
 */
function startSettings(client: BackendClient): SettingsModel {
  const settings = useSettings({
    client,
    applyLanguage: setLanguage,
    legacy: legacyLanguage(storageOf(globalThis)),
  })
  client.onEvent('settings.changed', state => settings.changed(state))
  void settings.load()
  markUsable(settings)

  return settings
}

/**
 * What the parameters forget when a session ends. The initial values are the vehicle's too: another one has its own, from its
 * own first download. A download that waited for a write is for the session that ended: it is not made when nobody is connected
 * (when the next vehicle comes up, its own download is the one that waits, and stays).
 *
 * @param parameters the parameters
 * @param disconnected whether the link is ended (and not another vehicle connected)
 */
function sessionEnded(parameters: ParamsModel, disconnected: boolean): void {
  parameters.clearInitial()

  if (disconnected) {
    parameters.cancelDeferred()
  }
}

/** How the user is asked a question: it is answered yes or no. */
type Asks = (question: string) => Promise<boolean>

/**
 * What the staged changes follow of the vehicle.
 *
 * @param staged the staged changes
 * @param parameters the parameters
 * @param vehicle the vehicle link
 */
function followVehicle(staged: StagedModel, parameters: ParamsModel, vehicle: Vehicle): void {
  // What was staged is for the vehicle it was staged on: not for the next one, which may have parameters of the same names.
  watch(vehicle.connection, (next, before) => {
    if (endsSession(next, before)) {
      staged.reset()
      sessionEnded(parameters, next.state === 'disconnected')
    }
  })
  // A download, or another ground station, may give a parameter the value that is queued for it: nothing is left to write then.
  watch(parameters.params, () => staged.dropMatching())
  // Selecting a parameter that has a change queued shows the value queued for it (what will be written), not the vehicle's.
  watch(parameters.selected, id => {
    const queued = staged.changes.value.find(change => change.id === id)
    if (queued) {
      parameters.editDraft(showNumber(queued.to))
    }
  })
}

/**
 * The staged changes, written while a vehicle is connected.
 *
 * @param client the link to the backend
 * @param parameters the parameters
 * @param vehicle the vehicle link
 * @param asks how the user is asked
 * @param asks.confirm the single question before the writes
 * @param asks.confirmHold the hold before a tuning write to a vehicle that is armed
 * @returns the staged changes
 */
function stagedFor(
  client: BackendClient,
  parameters: ParamsModel,
  vehicle: Vehicle,
  asks: { confirm: Asks, confirmHold: Asks },
): StagedModel {
  const staged = useStaged({
    client,
    parameters,
    isConnected: () => vehicle.connection.value.state === 'connected',
    ...asks,
    armedState: () => armedNow(vehicle.telemetry.value),
  })
  followVehicle(staged, parameters, vehicle)

  return staged
}

/**
 * The messages, started when a vehicle is connected. What the vehicle says new that is a warning or worse is a toast (what
 * was said before, and is replayed into the list, is not).
 *
 * @param client the link to the backend
 * @param vehicle the vehicle link
 * @returns the messages
 */
function startMessages(client: BackendClient, vehicle: Vehicle): MessagesModel {
  const messages = useMessages({
    client,
    announce: message => {
      const severity = toastSeverity(message)
      if (severity) {
        useToasts().push({ severity, text: message.text })
      }
    },
  })
  vehicle.onSession(connected => {
    if (connected) {
      messages.start()
    }
  })
  // Disconnected (not just lost or being brought back): nobody is listening, and a failsafe is not the next vehicle's.
  watch(vehicle.connection, ({ state }) => {
    if (state === 'disconnected') {
      messages.stop()
    }
  })

  return messages
}

/** What the logs are started with. */
interface LogsStart {
  /** The link to the backend. */
  client: BackendClient
  /** The vehicle link. */
  vehicle: Vehicle
  /** The settings (the preferences about logs are in them). */
  settings: SettingsModel
  /** The parameters (the list of logs waits while their list is being downloaded). */
  parameters: ParamsModel
  /** Asks the user a question (a removal that a changed setting would make is asked about first). */
  confirm: (question: string) => Promise<boolean>
  /** The motor test (the armed state while it runs, and just after, is its own, and is no flight to land from). */
  motorTest: MotorTestModel
}

/**
 * Puts the two preferences that remove something back to a choice (the user said no to what the change would remove).
 *
 * @param settings the settings
 * @param to the choice
 */
async function restoreRemoval(settings: SettingsModel, to: Removal): Promise<void> {
  await settings.setUi(RETENTION_KEY, String(to.retentionDays))
  await settings.setUi(SIZE_CAP_KEY, String(to.sizeCapMb))
}

/**
 * The metadata of each vehicle that is connected is downloaded, and what the metadata finds unusual about the draft follows the
 * metadata, whenever it is loaded or replaced.
 *
 * @param deps the vehicle, the metadata and the settings
 * @param parameters the parameters
 */
function followMetadata(deps: MetadataDownloadDeps, parameters: ParamsModel): void {
  startMetadataDownload(deps)
  watch(deps.metadata.metadata, () => parameters.refreshWarning())
}

/**
 * A vehicle that has just been connected has its parameters downloaded. A link that came back to the same vehicle (`resumed`) has
 * them downloaded again too, but that does not replace the initial values: only the user's Download does, and a connection to
 * another vehicle. A new connection shows the list the backend kept of the vehicle while its download runs (#38).
 *
 * @param vehicle the vehicle link
 * @param parameters the parameters
 */
function downloadOnConnect(vehicle: Vehicle, parameters: ParamsModel): void {
  vehicle.onSession(connected => {
    const resumed = vehicle.connection.value.resumed === true

    return connected && void parameters.refresh({ keepInitial: resumed, fromCache: !resumed })
  })
}

/**
 * The calibration of the vehicle's sensors. It is the vehicle's: another vehicle, or none, has no calibration, so it goes
 * with every connected report that is not the same vehicle coming back (what a lost link ended is told until then).
 *
 * @param client the link to the backend
 * @param vehicle the vehicle link
 * @returns the calibration
 */
function startCalibration(client: BackendClient, vehicle: Vehicle): CalibrationModel {
  const calibration = useCalibration({ client, connection: vehicle.connection, telemetry: vehicle.telemetry })
  // (A link that is lost ends the calibration, and the model says so; what it says stays until another vehicle is connected.)
  watch(vehicle.connection, next => {
    if (isAnotherVehicle(next)) {
      calibration.reset()
    }
  })

  return calibration
}

/**
 * What the Setup pages ask of the vehicle besides parameters. What the board said is the vehicle's: another vehicle, or none, has
 * its own, so it goes with every connected report that is not the same vehicle coming back.
 *
 * @param client the link to the backend
 * @param vehicle the vehicle link
 * @returns the setup's details
 */
function startSetup(client: BackendClient, vehicle: Vehicle): SetupModel {
  const setup = useSetup({ client })
  watch(vehicle.connection, next => {
    if (isVehicleGone(next)) {
      setup.reset()
    }
    // The flight controls name the modes of the vehicle's kind: they are read as soon as there is a vehicle.
    if (next.state === 'connected') {
      void setup.loadModes()
    }
  })

  return setup
}

/**
 * The hold that a tuning change gets while the vehicle is armed (it applies in flight): the question of the write, held for.
 *
 * @param confirmWith asks the user with its own options
 * @param vehicle the vehicle link
 * @returns asks the question as a hold
 */
function holdOf(confirmWith: (options: SafetyOptions) => Promise<boolean>, vehicle: Vehicle): Asks {
  return question => {
    const info = vehicle.connection.value.vehicle

    return confirmWith({
      title: say('staged.tuning.holdTitle'),
      what: question,
      vehicle: info === undefined ? '' : say('topBar.vehicleValue', { ...info }),
      level: 'hold',
      tone: 'warn',
      confirmLabel: say('staged.tuning.holdButton'),
    })
  }
}

/**
 * The vehicle's logs. They are the vehicle's: another vehicle, or none, has its own. So they go when the session ends, and with
 * every connected report that is not the same vehicle coming back (`resumed`), also one that follows another with no gap.
 *
 * @param deps the link, the vehicle, the settings and the way to ask the user
 * @returns the logs and their housekeeping
 */
function startLogs(deps: LogsStart): Pick<ConfiguratorHandle, 'logs' | 'housekeeping'> {
  const { client, vehicle, settings } = deps
  const logs = useVehicleLogs({
    client,
    connection: vehicle.connection,
    telemetry: vehicle.telemetry,
    parametersLoading: () => deps.parameters.list.value === 'loading',
  })
  watch(vehicle.connection, next => {
    if (isVehicleGone(next)) {
      logs.reset()
    }
  })
  const tell = useToasts().push
  const prefs = () => logsPrefsOf(key => settings.uiValue(key))
  // Every removal is held to the choice that was ACCEPTED (see the guard), not to what is chosen at this moment.
  const holder: { guard?: Guard } = {}
  const held = () => holder.guard?.accepted() ?? prefs()
  const housekeeping = useHousekeeping({ client, prefs: held, tell })
  // Old copies are looked at when the settings have been read, and after every download (which may have filled the disk).
  const restore = (to: Removal) => restoreRemoval(settings, to)
  const guard = useHousekeepingGuard({ housekeeping, prefs, confirm: deps.confirm, restore, tell })
  holder.guard = guard
  watch(settings.loaded, loaded => loaded && (guard.begin(), void housekeeping.run()), { immediate: true })
  // A change of what to remove removes nothing by itself: it is asked about first (see the guard).
  watch(() => `${prefs().retentionDays}/${prefs().sizeCapMb}`, () => settings.loaded.value && guard.changed())
  watch(logs.outcome, outcome => outcome?.kind === 'downloaded' && void housekeeping.run())
  const { connection, telemetry } = vehicle
  useAutoDownload({ logs, connection, telemetry, enabled: () => prefs().autoDownload, tell, quiet: deps.motorTest.busy })

  return { logs, housekeeping }
}

/**
 * What the parameters ask about a draft: whether it is a value at all (an error) and what the loaded metadata finds unusual
 * about it (a warning, which does not stop a write).
 *
 * @param metadata the metadata
 * @returns the two checks
 */
function draftChecks(metadata: ReturnType<typeof useMetadata>): Pick<ParamsDeps, 'problemWith' | 'warningWith'> {
  return {
    problemWith: validateDraft,
    warningWith: (param, text) => draftWarning(metadata.metadata.value, param, text),
  }
}

/**
 * Starts following what the backend says: its state, a parameter the vehicle announces, and the vehicle itself.
 *
 * @param client the link to the backend
 * @param vehicle the vehicle link
 * @param parameters the parameters
 */
function listen(client: BackendClient, vehicle: Vehicle, parameters: ParamsModel): void {
  downloadOnConnect(vehicle, parameters)
  client.onState(state => vehicle.backendChanged(state))
  client.onEvent('params.changed', param => parameters.announced(param))
  void vehicle.watch()
}

/**
 * Whether the vehicle is armed or may be: unknown (no telemetry, or no recent heartbeat) counts as armed.
 *
 * @param vehicle the vehicle link
 * @returns true if it may be armed
 */
function mayBeArmed(vehicle: Vehicle): boolean {
  return armedNow(vehicle.telemetry.value) !== false
}

/**
 * The models of the logs on this computer: the Flights view, the message browser and the Spectrum.
 *
 * @param client the link to the backend
 * @param confirm asks the user (a file larger than 500 MB is not imported before the user says yes)
 * @returns the three models
 */
function logModels(
  client: BackendClient,
  confirm: (question: string) => Promise<boolean>,
): Pick<ConfiguratorHandle, 'flights' | 'browser' | 'spectrum' | 'replay'> {
  return {
    flights: useFlights({ client, confirm }),
    browser: useLogBrowser({ client }),
    spectrum: useSpectrum({ client }),
    replay: useReplay({ client }),
  }
}

/** What the snapshots take from the rest of the interface, besides the vehicle. */
type SnapshotsFrom = Pick<SnapshotsDeps, 'client' | 'fail' | 'confirm' | 'parameters'>

/**
 * The snapshots and parameter files: the parameters are written from them one after the other, and nothing while the vehicle
 * may be armed. And the comparison with a file or the firmware's defaults (#40), whose rows copied across go to their review,
 * and ArduPilot's frame presets (#41), whose changes go there too.
 *
 * @param deps the link to the backend, how a failure is recorded, the questions and the parameters
 * @param vehicle the vehicle link
 * @param model the parameter metadata
 * @returns the snapshots, the comparison and the presets
 */
function snapshotsFor(
  deps: SnapshotsFrom,
  vehicle: Vehicle,
  model: MetadataModel,
): Pick<ConfiguratorHandle, 'snapshots' | 'compare' | 'presets'> {
  const { connection } = vehicle
  const metadata = () => model.metadata.value
  // ArduPilot's renames (#202): a file from an older firmware is reviewed and compared under the vehicle's names.
  const renames = renameSource({ client: deps.client, connection })
  const snapshots = useSnapshots({ ...deps, connection, metadata, mayBeArmed: () => mayBeArmed(vehicle), renames })
  const compare = useCompare({ client: deps.client, params: deps.parameters.params, connection, metadata, snapshots, renames })
  const armed = () => mayBeArmed(vehicle)
  const presets = useFramePresets({
    client: deps.client, params: deps.parameters.params, connection, metadata, snapshots, mayBeArmed: armed, renames,
  })

  return { snapshots, compare, presets }
}

/**
 * Keeps the path of a metadata file that was loaded by hand, for the load at start: only a name the backend reads (`.json`), else
 * a file that loaded fine would be a failure at every start. Then it says once that the path was not kept, and why.
 *
 * @param settings the settings
 * @param path the path of the file
 */
function keepMetadataPath(settings: SettingsModel, path: string): void {
  if (readableAtStart(path)) {
    void settings.setUi(METADATA_PATH_KEY, path)

    return
  }
  useToasts().push({ severity: 'warning', text: say('notice.metadataPathNotKept', { path }), long: true })
}

/**
 * The link's quality, started: it follows what the backend measures while a vehicle is connected.
 *
 * @param client the link to the backend
 * @param vehicle the vehicle link
 * @returns the link's quality
 */
function startLink(client: BackendClient, vehicle: Vehicle): LinkStatsModel {
  const link = useLinkStats({ client, connection: vehicle.connection })
  void link.watch()

  return link
}

/**
 * The link's signing, started: the status bar shows it on every screen.
 *
 * @param client the link to the backend
 * @returns the signing
 */
function startSigning(client: BackendClient): SigningModel {
  const signing = useSigning({ client })
  void signing.watch()

  return signing
}

/**
 * The serial bridge, started: it follows the backend's state from the start, so a port that is locked is shown on every screen.
 *
 * @param client the link to the backend
 * @returns the bridge
 */
function startSerialBridge(client: BackendClient): SerialBridgeModel {
  const bridge = useSerialBridge({ client })
  void bridge.watch()

  return bridge
}

/**
 * What goes over the link besides the vehicle's own: its quality, and the serial bridge.
 *
 * @param client the link to the backend
 * @param vehicle the vehicle link
 * @returns the two, started
 */
function linkModels(client: BackendClient, vehicle: Vehicle): Pick<ConfiguratorHandle, 'link' | 'serialBridge'> {
  return { link: startLink(client, vehicle), serialBridge: startSerialBridge(client) }
}

/**
 * The recording of the connections, started: what the backend is doing is asked once, and followed after.
 *
 * @param client the link to the backend
 * @param settings the settings
 * @returns the recording
 */
function startRecording(client: BackendClient, settings: SettingsModel): RecordingModel {
  const recording = useRecording({ client, settings })
  void recording.refresh()

  return recording
}

/**
 * Starts listening to the backend on `transport`, and makes the result the one components get from
 * `useConfigurator()`.
 *
 * @param transport the link to the backend (the host's bridge, or the mock)
 * @param confirm answers the questions instead of the dialog (tests give theirs)
 * @returns the handle
 */
export function createConfigurator(
  transport: Transport,
  confirm?: (question: string) => Promise<boolean>,
): ConfiguratorHandle {
  const client = createBackendClient(transport)
  const confirmation = shallowRef<Confirmation | null>(null)
  const error = shallowRef<string | null>(null)
  const fail = (message: string | null) => void (error.value = message)
  const askUser = confirm ?? ((question: string) => ask(confirmation, question))
  const settings = startSettings(client)
  const metadata = useMetadata({ client, rememberPath: path => keepMetadataPath(settings, path) })
  const vehicle = useVehicle({ client, fail })
  const parameters = useParams({ client, fail, ...draftChecks(metadata) })
  const { snapshots, compare, presets } = snapshotsFor({ client, fail, confirm: askUser, parameters }, vehicle, metadata)
  const messages = startMessages(client, vehicle)
  const confirmWith = (options: SafetyOptions) => (confirm ? confirm(options.what) : ask(confirmation, options.what, options))
  const staged = stagedFor(client, parameters, vehicle, { confirm: askUser, confirmHold: holdOf(confirmWith, vehicle) })
  const motorTest = useMotorTest({ client, connection: vehicle.connection, telemetry: vehicle.telemetry, parameters })
  const { logs, housekeeping } = startLogs({ client, vehicle, settings, parameters, confirm: askUser, motorTest })
  listen(client, vehicle, parameters)
  followMetadata({ vehicle, metadata, settings }, parameters)
  const models = {
    vehicle, parameters, metadata, snapshots, compare, presets, settings, messages, logs, housekeeping, staged,
    ...linkModels(client, vehicle), ...logModels(client, askUser), setup: startSetup(client, vehicle),
    calibration: startCalibration(client, vehicle), motorTest, tuning: useTuningStream({ client }),
    analysis: useAnalysis({ client }), map: useMapSettings({ client, settings }),
    recording: startRecording(client, settings), forwarding: useForwarding({ client, settings }), signing: startSigning(client),
  }
  current = { ...models, fields: fieldsOf(models, error), confirmation, confirmWith }

  return current
}

/**
 * The state and actions that `createConfigurator` started.
 *
 * @returns the handle
 */
export function useConfigurator(): ConfiguratorHandle {
  if (!current) {
    throw new Error('createConfigurator() has not been called')
  }

  return current
}
