// The devices attached to a vehicle besides its own sensors, as the Setup › Devices page needs them: which there are, whether
// each is set up (its type parameter is not 0), and for the GPS (#106) the parameters of each unit, under the names the firmware
// has (GPS1_TYPE since 4.6, GPS_TYPE before), where each unit is connected, and the names of the values. The values and their
// names are ArduPilot's own (libraries/AP_GPS/AP_GPS_Params.cpp `TYPE`, `CAN_NODEID`, `POS_X`; libraries/AP_GPS/AP_GPS.cpp
// `_AUTO_SWITCH`, `_PRIMARY`, `_AUTO_CONFIG`; the other devices' type parameters in their libraries), and a value not in a list
// is shown as its number. Nothing here talks to the vehicle: the page writes through the parameter panel.
import type { GpsGroup } from '@/generated/app'
import type { Named } from './frame'

/** The devices of the page, in its order. */
export type DeviceId = 'gps' | 'rangefinder' | 'flow' | 'gimbal' | 'camera' | 'adsb' | 'gear'

/**
 * A device, and the parameters that say whether it is set up: it is when any of them is not 0 (a vehicle that has none of them
 * has no such feature in its firmware).
 */
export interface Device {
  /** Which device. */
  id: DeviceId
  /** Its parameters that are 0 when it is not set up. */
  params: readonly string[]
}

/** The devices, in the order of the page (the GPS first: every vehicle that flies by position needs one). */
export const DEVICES: readonly Device[] = [
  { id: 'gps', params: ['GPS1_TYPE', 'GPS2_TYPE', 'GPS_TYPE', 'GPS_TYPE2'] },
  { id: 'rangefinder', params: ['RNGFND1_TYPE'] },
  { id: 'flow', params: ['FLOW_TYPE'] },
  { id: 'gimbal', params: ['MNT1_TYPE'] },
  { id: 'camera', params: ['CAM1_TYPE'] },
  { id: 'adsb', params: ['ADSB_TYPE'] },
  { id: 'gear', params: ['LGR_ENABLE', 'RELAY1_FUNCTION'] },
]

/** Whether a device is set up (`on`), not set up (`off`), or not in this vehicle's firmware (`missing`). */
export type DeviceState = 'on' | 'off' | 'missing'

/**
 * Whether a device is set up.
 *
 * @param device the device
 * @param value what the vehicle has for a parameter, or undefined when it has no such parameter
 * @returns the state
 */
export function deviceState(device: Device, value: (id: string) => number | undefined): DeviceState {
  const values = device.params.map(value).filter((one): one is number => one !== undefined)
  if (values.length === 0) {
    return 'missing'
  }

  return values.some(one => one !== 0) ? 'on' : 'off'
}

/** The parameters of one GPS unit, under the names of the firmware. */
export interface GpsUnitParams {
  /** GPSn_TYPE: the kind of receiver (0 none). */
  type: string
  /** GPSn_POS_X: the antenna forward of the centre (m). */
  x: string
  /** GPSn_POS_Y: the antenna right of the centre (m). */
  y: string
  /** GPSn_POS_Z: the antenna below the centre (m). */
  z: string
  /** GPSn_CAN_NODEID: the DroneCAN node the autopilot found it on (read only). */
  node: string
}

/** The parameters of the GPS: each unit's, and the ones of both (which is used, which is first, and the configuration). */
export interface GpsParams {
  /** The first unit's, and the second's. */
  units: [GpsUnitParams, GpsUnitParams]
  /** GPS_AUTO_SWITCH: which unit is used. */
  autoSwitch: string
  /** GPS_PRIMARY: which unit is the first choice. */
  primary: string
  /** GPS_AUTO_CONFIG: whether the autopilot configures the receivers. */
  autoConfig: string
}

/** The names since ArduPilot 4.6 (libraries/AP_GPS/AP_GPS_Params.cpp, a group of parameters for each unit). */
const NEW_NAMES: GpsParams = {
  units: [
    { type: 'GPS1_TYPE', x: 'GPS1_POS_X', y: 'GPS1_POS_Y', z: 'GPS1_POS_Z', node: 'GPS1_CAN_NODEID' },
    { type: 'GPS2_TYPE', x: 'GPS2_POS_X', y: 'GPS2_POS_Y', z: 'GPS2_POS_Z', node: 'GPS2_CAN_NODEID' },
  ],
  autoSwitch: 'GPS_AUTO_SWITCH',
  primary: 'GPS_PRIMARY',
  autoConfig: 'GPS_AUTO_CONFIG',
}

/** The names before (the firmware converts them: lib/params/renameTable.ts). */
const OLD_NAMES: GpsParams = {
  units: [
    { type: 'GPS_TYPE', x: 'GPS_POS1_X', y: 'GPS_POS1_Y', z: 'GPS_POS1_Z', node: 'GPS_CAN_NODEID1' },
    { type: 'GPS_TYPE2', x: 'GPS_POS2_X', y: 'GPS_POS2_Y', z: 'GPS_POS2_Z', node: 'GPS_CAN_NODEID2' },
  ],
  autoSwitch: 'GPS_AUTO_SWITCH',
  primary: 'GPS_PRIMARY',
  autoConfig: 'GPS_AUTO_CONFIG',
}

/**
 * The GPS parameters under the names the vehicle has (the new ones unless it has the old GPS_TYPE and not GPS1_TYPE).
 *
 * @param has whether the vehicle has a parameter
 * @returns the names
 */
export function gpsParams(has: (id: string) => boolean): GpsParams {
  return has('GPS_TYPE') && !has('GPS1_TYPE') ? OLD_NAMES : NEW_NAMES
}

/**
 * Every parameter the GPS part of the page may write (the detected node ids are the vehicle's, never written).
 *
 * @param names the names
 * @returns them, in the order of the page
 */
export function gpsWrites(names: GpsParams): string[] {
  return [...names.units.flatMap(unit => [unit.type, unit.x, unit.y, unit.z]), names.autoSwitch, names.primary, names.autoConfig]
}

/** GPSn_TYPE (AP_GPS_Params.cpp `TYPE`; 3, 4 and 12 are not in the list). */
export const GPS_TYPES: readonly Named[] = [
  { value: 0, name: 'None' },
  { value: 1, name: 'AUTO' },
  { value: 2, name: 'uBlox' },
  { value: 5, name: 'NMEA' },
  { value: 6, name: 'SiRF' },
  { value: 7, name: 'HIL' },
  { value: 8, name: 'SwiftNav' },
  { value: 9, name: 'DroneCAN' },
  { value: 10, name: 'Septentrio(SBF)' },
  { value: 11, name: 'Trimble(GSOF)' },
  { value: 13, name: 'ERB' },
  { value: 14, name: 'MAVLink' },
  { value: 15, name: 'NOVA' },
  { value: 16, name: 'HemisphereNMEA' },
  { value: 17, name: 'uBlox-MovingBaseline-Base' },
  { value: 18, name: 'uBlox-MovingBaseline-Rover' },
  { value: 19, name: 'MSP' },
  { value: 20, name: 'AllyStar' },
  { value: 21, name: 'ExternalAHRS' },
  { value: 22, name: 'DroneCAN-MovingBaseline-Base' },
  { value: 23, name: 'DroneCAN-MovingBaseline-Rover' },
  { value: 24, name: 'UnicoreNMEA' },
  { value: 25, name: 'UnicoreMovingBaselineNMEA' },
  { value: 26, name: 'Septentrio-DualAntenna(SBF)' },
]

/** GPS_AUTO_SWITCH (AP_GPS.cpp `_AUTO_SWITCH`). */
export const GPS_AUTO_SWITCH: readonly Named[] = [
  { value: 0, name: 'Use primary' },
  { value: 1, name: 'UseBest' },
  { value: 2, name: 'Blend' },
  { value: 4, name: 'Use primary if 3D fix or better' },
]

/** GPS_PRIMARY (AP_GPS.cpp `_PRIMARY`). */
export const GPS_PRIMARY: readonly Named[] = [
  { value: 0, name: 'FirstGPS' },
  { value: 1, name: 'SecondGPS' },
]

/** GPS_AUTO_CONFIG (AP_GPS.cpp `_AUTO_CONFIG`). */
export const GPS_AUTO_CONFIG: readonly Named[] = [
  { value: 0, name: 'Disables automatic configuration' },
  { value: 1, name: 'Enable automatic configuration for Serial GPSes only' },
  { value: 2, name: 'Enable automatic configuration for DroneCAN as well' },
  { value: 3, name: 'Clear all configurations not set by ardupilot (UBlox only)' },
]

/** The GPS types that are a DroneCAN node. */
const DRONECAN_TYPES: readonly number[] = [9, 22, 23]

/** The GPS types that come over a link of their own, not a serial port given to GPS: HIL, MAVLink, the external AHRS. */
const NOT_SERIAL_TYPES: readonly number[] = [7, 14, 21]

/** SERIALn_PROTOCOL 5: the port is a GPS. */
const GPS_PROTOCOL = 5

/** Where a GPS unit is connected. */
export type GpsWhere
  = | { kind: 'off' }
    | { kind: 'dronecan', node: number | null }
    | { kind: 'serial', port: number | null }
    | { kind: 'link' }

/**
 * The serial port the n-th unit gets: ArduPilot gives the ports set to GPS out in order, the first to the first unit.
 *
 * @param unit which unit, 0 or 1
 * @param protocols the SERIALn_PROTOCOL of each port, by port number
 * @returns the port, or null when there are not that many
 */
function serialPortOf(unit: number, protocols: ReadonlyMap<number, number>): number | null {
  const ports = [...protocols].filter(([, protocol]) => protocol === GPS_PROTOCOL).map(([port]) => port).sort((a, b) => a - b)

  return ports[unit] ?? null
}

/**
 * The DroneCAN node a unit was found on, or null before the autopilot has found one (0).
 *
 * @param node its GPSn_CAN_NODEID, or undefined
 * @returns the node, or null
 */
function nodeOf(node: number | undefined): number | null {
  return node !== undefined && node > 0 ? node : null
}

/**
 * Where a GPS unit is connected: off; a DroneCAN node (the one the autopilot detected, null before it has); a serial port (the
 * n-th port set to GPS for the n-th unit, as ArduPilot gives them out; null when there is none); or a link of its own.
 *
 * @param unit which unit, 0 or 1
 * @param type its GPSn_TYPE
 * @param node its detected node id (GPSn_CAN_NODEID), or undefined
 * @param protocols the SERIALn_PROTOCOL of each port, by port number
 * @returns where it is
 */
export function gpsWhere(
  unit: number,
  type: number,
  node: number | undefined,
  protocols: ReadonlyMap<number, number>,
): GpsWhere {
  if (type === 0) {
    return { kind: 'off' }
  }
  if (DRONECAN_TYPES.includes(type)) {
    return { kind: 'dronecan', node: nodeOf(node) }
  }

  return NOT_SERIAL_TYPES.includes(type) ? { kind: 'link' } : { kind: 'serial', port: serialPortOf(unit, protocols) }
}

/** How long (ms) after the vehicle last reported a GPS its values are no longer shown: they would look current. */
export const GPS_OLD_MS = 3000

/**
 * A GPS report, unless it is old.
 *
 * @param group the report, or undefined
 * @returns it, or undefined when there is none or it is older than GPS_OLD_MS
 */
export function freshGps(group: GpsGroup | undefined): GpsGroup | undefined {
  return group !== undefined && group.ageMs <= GPS_OLD_MS ? group : undefined
}

/** The names of GPS_FIX_TYPE's values, in order (the messages are `telemetry.fix.<name>`). */
const FIX_NAMES = ['nogps', 'nofix', 'fix2d', 'fix3d', 'dgps', 'rtkfloat', 'rtkfixed', 'static', 'ppp']

/**
 * The message of a fix type.
 *
 * @param fixType GPS_FIX_TYPE
 * @returns its key (`telemetry.fix.other` for a value with no name)
 */
export function fixKey(fixType: number): string {
  return `telemetry.fix.${FIX_NAMES[fixType] ?? 'other'}`
}
