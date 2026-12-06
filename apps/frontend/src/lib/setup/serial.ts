// The serial ports page's tables. The protocol and baud lists are ArduPilot's own
// (libraries/AP_SerialManager/AP_SerialManager.cpp lines 188 and 169: SERIALn_PROTOCOL and SERIALn_BAUD): the names are the
// vehicle's own vocabulary (MAVLink2, Rangefinder, ...), and a value not in a list is shown as its number. A baud is the code
// the parameter holds: 57 is 57600, 1500 is 1.5 million.

import type { Named } from './frame'

/** SERIALn_PROTOCOL (the name of -1, "None", is a message of the interface). */
export const PROTOCOLS: readonly Named[] = [
  { value: 1, label: 'MAVLink1' },
  { value: 2, label: 'MAVLink2' },
  { value: 3, label: 'Frsky D' },
  { value: 4, label: 'Frsky SPort' },
  { value: 5, label: 'GPS' },
  { value: 7, label: 'Alexmos Gimbal Serial' },
  { value: 8, label: 'Gimbal' },
  { value: 9, label: 'Rangefinder' },
  { value: 10, label: 'FrSky SPort Passthrough (OpenTX)' },
  { value: 11, label: 'Lidar360' },
  { value: 13, label: 'Beacon' },
  { value: 14, label: 'Volz servo out' },
  { value: 15, label: 'SBus servo out' },
  { value: 16, label: 'ESC Telemetry' },
  { value: 17, label: 'Devo Telemetry' },
  { value: 18, label: 'OpticalFlow' },
  { value: 19, label: 'RobotisServo' },
  { value: 20, label: 'NMEA Output' },
  { value: 21, label: 'WindVane' },
  { value: 22, label: 'SLCAN' },
  { value: 23, label: 'RCIN' },
  { value: 24, label: 'EFI Serial' },
  { value: 25, label: 'LTM' },
  { value: 26, label: 'RunCam' },
  { value: 27, label: 'HottTelem' },
  { value: 28, label: 'Scripting' },
  { value: 29, label: 'Crossfire VTX' },
  { value: 30, label: 'Generator' },
  { value: 31, label: 'Winch' },
  { value: 32, label: 'MSP' },
  { value: 33, label: 'DJI FPV' },
  { value: 34, label: 'AirSpeed' },
  { value: 35, label: 'ADSB' },
  { value: 36, label: 'AHRS' },
  { value: 37, label: 'SmartAudio' },
  { value: 38, label: 'FETtecOneWire' },
  { value: 39, label: 'Torqeedo' },
  { value: 40, label: 'AIS' },
  { value: 41, label: 'CoDevESC' },
  { value: 42, label: 'DisplayPort' },
  { value: 43, label: 'MAVLink High Latency' },
  { value: 44, label: 'IRC Tramp' },
  { value: 45, label: 'DDS XRCE' },
  { value: 46, label: 'IMUDATA' },
  { value: 48, label: 'PPP' },
  { value: 49, label: 'i-BUS Telemetry' },
  { value: 50, label: 'IOMCU' },
]

/** SERIALn_BAUD: the code, and the speed it stands for. */
export const BAUDS: readonly Named[] = [
  { value: 1, label: '1200' },
  { value: 2, label: '2400' },
  { value: 4, label: '4800' },
  { value: 9, label: '9600' },
  { value: 19, label: '19200' },
  { value: 38, label: '38400' },
  { value: 57, label: '57600' },
  { value: 111, label: '111100' },
  { value: 115, label: '115200' },
  { value: 230, label: '230400' },
  { value: 256, label: '256000' },
  { value: 460, label: '460800' },
  { value: 500, label: '500000' },
  { value: 921, label: '921600' },
  { value: 1500, label: '1.5 Mbaud' },
  { value: 2000, label: '2 Mbaud' },
  { value: 12500000, label: '12.5 Mbaud' },
]

/** The most ports a board has (SERIAL0 to SERIAL9). */
export const MAX_PORTS = 10

/** The protocols that carry MAVLink: a port set to one may be the way a ground station talks to the vehicle. */
const MAVLINK = [1, 2, 43]

/**
 * The parameters of a port.
 *
 * @param port the port, 0 for SERIAL0
 * @returns its protocol, its baud and its options (a bitmask, the names of its bits are the metadata's)
 */
export function portParams(port: number): { protocol: string, baud: string, options: string } {
  return { protocol: `SERIAL${port}_PROTOCOL`, baud: `SERIAL${port}_BAUD`, options: `SERIAL${port}_OPTIONS` }
}

/**
 * The ports this vehicle has: those whose protocol and baud are both on it.
 *
 * @param has whether a parameter is on the vehicle
 * @returns their numbers, in order
 */
export function portsOn(has: (id: string) => boolean): number[] {
  const all = Array.from({ length: MAX_PORTS }, (_unused, port) => port)

  return all.filter(port => has(portParams(port).protocol) && has(portParams(port).baud))
}

/**
 * How many ports are in use: the protocol is not -1 (none).
 *
 * @param protocols the protocol of each port
 * @returns the count
 */
export function inUse(protocols: readonly number[]): number {
  return protocols.filter(protocol => protocol !== -1).length
}

/**
 * Whether changing this port may cut the connection the app talks over: a port that carries MAVLink now, or SERIAL0 (the port a
 * ground station usually connects to). The page says "may": it does not know which port the link is on.
 *
 * @param port the port
 * @param protocolNow the protocol it has now
 * @returns true when a change may cut it
 */
export function mayCutLink(port: number, protocolNow: number): boolean {
  return port === 0 || MAVLINK.includes(protocolNow)
}

/**
 * Whether a write changed a port.
 *
 * @param written the parameters written
 * @param port the port
 * @returns true when its protocol, its speed or its options are among them
 */
function wasWritten(written: readonly string[], port: number): boolean {
  return Object.values(portParams(port)).some(id => written.includes(id))
}

/**
 * The ports a write changed that may cut the link when the vehicle reboots: the ones that carried MAVLink before the write (or
 * are SERIAL0).
 *
 * @param written the parameters written and not rebooted for yet
 * @param was what each had before it was written
 * @param now what the vehicle has now
 * @returns the ports, in order
 */
export function cutByReboot(
  written: readonly string[],
  was: Readonly<Record<string, number>>,
  now: (id: string) => number | null,
): number[] {
  const ports = Array.from({ length: MAX_PORTS }, (_unused, port) => port)
  const before = (port: number) => was[portParams(port).protocol] ?? now(portParams(port).protocol) ?? -1

  return ports.filter(port => wasWritten(written, port) && mayCutLink(port, before(port)))
}

/**
 * Every parameter of some ports.
 *
 * @param ports the ports
 * @returns their protocol, baud and options parameters, in order
 */
export function idsOf(ports: readonly number[]): string[] {
  return ports.flatMap(port => Object.values(portParams(port)))
}
