// ArduCopter's flight modes as the app knows them WITHOUT a vehicle: the number, the name the backend gives it (the MAVLink
// dialect's COPTER_MODE, as `telemetry.mode` and `vehicle.modes` say it), and the name a dataflash log prints
// (ArduCopter/mode.h). A page with a vehicle shows the vehicle's own names (the backend's `vehicle.modes`); this table is for
// what has none (a log on this computer) and for the modes the app's safety rules name: those that bring the vehicle home or
// down by themselves (RTL, Land, SmartRTL), one fact in both encodings.

/** One mode of ArduCopter. */
export interface CopterMode {
  /** Its number (FLTMODEn, HEARTBEAT's custom mode). */
  number: number
  /** The dialect's name: what the backend says. */
  name: string
  /** What a log calls it. */
  logName?: string
  /** Whether it brings the vehicle home or down by itself. */
  escape?: true
}

/** ArduCopter's modes, by number. */
export const COPTER_MODES: readonly CopterMode[] = [
  { number: 0, name: 'STABILIZE', logName: 'Stabilize' },
  { number: 1, name: 'ACRO', logName: 'Acro' },
  { number: 2, name: 'ALT_HOLD', logName: 'AltHold' },
  { number: 3, name: 'AUTO', logName: 'Auto' },
  { number: 4, name: 'GUIDED', logName: 'Guided' },
  { number: 5, name: 'LOITER', logName: 'Loiter' },
  { number: 6, name: 'RTL', logName: 'RTL', escape: true },
  { number: 7, name: 'CIRCLE', logName: 'Circle' },
  { number: 9, name: 'LAND', logName: 'Land', escape: true },
  { number: 11, name: 'DRIFT', logName: 'Drift' },
  { number: 13, name: 'SPORT', logName: 'Sport' },
  { number: 14, name: 'FLIP', logName: 'Flip' },
  { number: 15, name: 'AUTOTUNE', logName: 'AutoTune' },
  { number: 16, name: 'POSHOLD', logName: 'PosHold' },
  { number: 17, name: 'BRAKE', logName: 'Brake' },
  { number: 18, name: 'THROW', logName: 'Throw' },
  { number: 19, name: 'AVOID_ADSB', logName: 'Avoid_ADSB' },
  { number: 20, name: 'GUIDED_NOGPS', logName: 'Guided_NoGPS' },
  { number: 21, name: 'SMART_RTL', logName: 'Smart_RTL', escape: true },
  { number: 22, name: 'FLOWHOLD', logName: 'FlowHold' },
  { number: 23, name: 'FOLLOW', logName: 'Follow' },
  { number: 24, name: 'ZIGZAG', logName: 'ZigZag' },
  { number: 25, name: 'SYSTEMID', logName: 'SystemID' },
  { number: 26, name: 'AUTOROTATE', logName: 'Autorotate' },
  { number: 27, name: 'AUTO_RTL', logName: 'Auto_RTL' },
  { number: 28, name: 'TURTLE' },
  { number: 29, name: 'RATE_ACRO' },
]

const escapes = COPTER_MODES.filter(mode => mode.escape === true)

/** The modes that bring the vehicle home or down by themselves, by number (the Setup page's slots). */
export const ESCAPE_MODE_NUMBERS: readonly number[] = escapes.map(mode => mode.number)

/** The same, by the backend's name (what the vehicle reports it flies in). */
export const ESCAPE_MODE_NAMES: readonly string[] = escapes.map(mode => mode.name)

/**
 * What a log calls a mode of ArduCopter.
 *
 * @param mode the mode number
 * @returns the name, or null for a number it has none for
 */
export function copterLogName(mode: number): string | null {
  return COPTER_MODES.find(one => one.number === mode)?.logName ?? null
}
