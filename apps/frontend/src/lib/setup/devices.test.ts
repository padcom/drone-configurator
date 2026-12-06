// The devices of Setup › Devices: whether each is set up, the GPS parameters under the firmware's names, and where a GPS unit is
// connected.
import { expect, it } from 'vitest'
import { DEVICES, GPS_TYPES, deviceState, gpsParams, gpsWhere, gpsWrites } from './devices'

/**
 * A lookup over some parameters.
 *
 * @param values the parameters
 * @returns the lookup
 */
function lookup(values: Record<string, number>): (id: string) => number | undefined {
  return id => values[id]
}

it('lists the GPS first, then the devices of the board, each with the parameters that say it is set up', () => {
  expect(DEVICES.map(device => device.id)).toEqual(['gps', 'rangefinder', 'flow', 'gimbal', 'camera', 'adsb', 'gear'])
})

it('says a device is set up when any of its parameters is not 0, not set up when all are 0, and missing without them', () => {
  const gps = DEVICES[0]!
  const gear = DEVICES.find(device => device.id === 'gear')!
  expect(deviceState(gps, lookup({ GPS1_TYPE: 9, GPS2_TYPE: 0 }))).toBe('on')
  expect(deviceState(gps, lookup({ GPS1_TYPE: 0, GPS2_TYPE: 0 }))).toBe('off')
  // an older firmware's names
  expect(deviceState(gps, lookup({ GPS_TYPE: 1 }))).toBe('on')
  expect(deviceState(gear, lookup({ LGR_ENABLE: 0, RELAY1_FUNCTION: 1 }))).toBe('on')
  expect(deviceState(gear, lookup({}))).toBe('missing')
})

it('takes the GPS parameters under the names the vehicle has: GPS1_ since 4.6, GPS_ before', () => {
  const now = gpsParams(id => ['GPS1_TYPE', 'GPS_TYPE'].includes(id))
  expect(now.units.map(unit => unit.type)).toEqual(['GPS1_TYPE', 'GPS2_TYPE'])
  expect(now.units[0].node).toBe('GPS1_CAN_NODEID')
  const before = gpsParams(id => id === 'GPS_TYPE')
  expect(before.units.map(unit => unit.type)).toEqual(['GPS_TYPE', 'GPS_TYPE2'])
  expect(before.units[1].x).toBe('GPS_POS2_X')
  expect(before.units[0].node).toBe('GPS_CAN_NODEID1')
  // what it writes: never the detected node ids
  expect(gpsWrites(now)).toEqual([
    'GPS1_TYPE',
    'GPS1_POS_X',
    'GPS1_POS_Y',
    'GPS1_POS_Z',
    'GPS2_TYPE',
    'GPS2_POS_X',
    'GPS2_POS_Y',
    'GPS2_POS_Z',
    'GPS_AUTO_SWITCH',
    'GPS_PRIMARY',
    'GPS_AUTO_CONFIG',
  ])
})

it('names DroneCAN 9, as ArduPilot does', () => {
  expect(GPS_TYPES.find(type => type.value === 9)?.label).toBe('DroneCAN')
  expect(GPS_TYPES.find(type => type.value === 1)?.label).toBe('AUTO')
})

it('says where a GPS unit is: off, a DroneCAN node, the n-th serial port set to GPS, or a link of its own', () => {
  const protocols = new Map([[1, 2], [3, 5], [4, 5], [2, 23]])
  expect(gpsWhere(0, 0, undefined, protocols)).toEqual({ kind: 'off' })
  expect(gpsWhere(0, 9, 125, protocols)).toEqual({ kind: 'dronecan', node: 125 })
  // not detected yet
  expect(gpsWhere(0, 9, 0, protocols)).toEqual({ kind: 'dronecan', node: null })
  expect(gpsWhere(0, 1, undefined, protocols)).toEqual({ kind: 'serial', port: 3 })
  expect(gpsWhere(1, 2, undefined, protocols)).toEqual({ kind: 'serial', port: 4 })
  expect(gpsWhere(0, 1, undefined, new Map([[1, 2]]))).toEqual({ kind: 'serial', port: null })
  expect(gpsWhere(0, 14, undefined, protocols)).toEqual({ kind: 'link' })
})
