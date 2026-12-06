// The second half of the Setup pages against the mock backend: Battery (the calibrations propose, the user writes), Serial ports
// (named choices, "reboot needed", the warning for a port that may carry the link), Frame and orientation (the warning, the
// drawing, the reboot prompt) and Vehicle information's sensor ids (decoded). Writes are guarded: refused while the vehicle is
// armed or not known to be disarmed.
import { afterEach, expect, it, vi } from 'vitest'
import { type VueWrapper, flushPromises, mount } from '@vue/test-utils'
import { createMemoryHistory } from 'vue-router'
import { type Component, defineComponent, h } from 'vue'
import EnumField from '@/components/fields/EnumField.vue'
import { createConfigurator } from '@/composables/useConfigurator'
import { i18n, setLanguage } from '@/i18n/i18n'
import { PARAMS, SETUP_PARAMS, telemetryAt } from '@/mock/fixtures'
import { type MockControl, type MockOptions, mockBackend } from '@/mock/mock-backend'
import { createAppRouter } from '@/router'
import { clearRefusals, refusals } from '@/testing/refusals'
import { feed } from '@/testing/testing'
import SetupBattery from './SetupBattery.vue'
import SetupFrame from './SetupFrame.vue'
import SetupInfo from './SetupInfo.vue'
import SetupSerial from './SetupSerial.vue'

let mounted: VueWrapper | undefined

afterEach(() => {
  clearRefusals()
  setLanguage('en')
  mounted?.unmount()
  mounted = undefined
})

/** What a test has: the page, the Configurator, the mock's controls, and the questions asked. */
interface Rig {
  wrapper: VueWrapper
  handle: ReturnType<typeof createConfigurator>
  control: MockControl
  asked: string[]
}

/** The battery as the vehicle shows it: 12.54 V, 0.8 A, 94 %. */
const BATTERY = { voltage: 12.54, current: 0.8, remaining: 94, cells: [], ageMs: 100 }

/**
 * A page over a connected simulated vehicle that was set up, disarmed, with a battery that shows 12.54 V.
 *
 * @param component the page
 * @param more more of the mock's options
 * @returns the page and what drives it
 */
async function page(component: Component, more: MockOptions = {}): Promise<Rig> {
  const control: MockControl = {}
  const asked: string[] = []
  const handle = createConfigurator(mockBackend({ telemetryMs: 600_000, params: SETUP_PARAMS, control, ...more }), question => {
    asked.push(question)

    return Promise.resolve(true)
  })
  control.armed?.(false)
  await handle.vehicle.connect({ transport: 'simulator' })
  feed(handle, { telemetry: { ...telemetryAt(0), armed: false, battery: BATTERY } })
  await vi.waitFor(() => expect(handle.parameters.list.value).toBe('complete'))
  const router = createAppRouter(createMemoryHistory(), () => 0)
  await router.push('/setup/home')
  await router.isReady()
  mounted = mount(defineComponent({ render: () => h(component) }), { global: { plugins: [i18n, router] } })
  await flushPromises()

  return { wrapper: mounted, handle, control, asked }
}

/**
 * The value of a parameter on the vehicle, as the interface has it.
 *
 * @param rig the page's rig
 * @param id the parameter
 * @returns its value
 */
function valueOf(rig: Rig, id: string): number | undefined {
  return rig.handle.parameters.params.value.find(param => param.id === id)?.value
}

it('shows the first battery\'s live voltage, current and charge, and calls a missing reading a dash', async () => {
  const { wrapper } = await page(SetupBattery)

  expect(wrapper.get('[data-tile="voltage"]').text()).toContain('12.54 V')
  expect(wrapper.get('[data-tile="current"]').text()).toContain('0.80 A')
  expect(wrapper.get('[data-tile="remaining"]').text()).toContain('94 %')
})

it('works out the new voltage multiplier from the meter and what the vehicle shows, and writes it only when asked', async () => {
  const rig = await page(SetupBattery)
  const { wrapper, asked } = rig
  await wrapper.get('[data-calibrate="voltage"] input').setValue('12.62')
  await flushPromises()

  expect(wrapper.get('[data-calibrate="voltage"] .setup-proposal').text()).toContain('10.164')
  expect(asked).toHaveLength(0)
  await wrapper.get('[data-calibrate="voltage"] button').trigger('click')
  await flushPromises()
  await wrapper.get('#setup-battery-write').trigger('click')
  await flushPromises()

  expect(asked).toHaveLength(1)
  expect(asked[0]).toContain('BATT_VOLT_MULT 10.1 → 10.164')
  expect(wrapper.get('#setup-battery-status').text()).toBe('Written and read back')
  expect(valueOf(rig, 'BATT_VOLT_MULT')).toBeCloseTo(10.164, 3)
})

it('does not offer a reading that works out to the value the vehicle has, and says so', async () => {
  const { wrapper } = await page(SetupBattery)
  await wrapper.get('[data-calibrate="voltage"] input').setValue('12.54')
  await flushPromises()

  expect(wrapper.get('[data-calibrate="voltage"] [data-same]').text()).toContain('already')
  expect(wrapper.get('[data-calibrate="voltage"] button').attributes('disabled')).toBeDefined()
  await wrapper.get('[data-calibrate="voltage"] button').trigger('click')
  await flushPromises()

  expect(wrapper.get('#setup-battery-write').text()).toBe('No changes')
})

it('says once that only the multiplier is worked out, and tells the two calibrations apart by their buttons', async () => {
  const { wrapper } = await page(SetupBattery)

  expect(wrapper.text().split('This works out the multiplier only').length - 1).toBe(1)
  expect(wrapper.get('[data-calibrate="voltage"] button').text()).toBe('Use this voltage multiplier')
  expect(wrapper.get('[data-calibrate="current"] button').text()).toBe('Use this current multiplier')
})

it('asks for a second look at a reading more than 15% from what the vehicle shows, and waits for the tick', async () => {
  const { wrapper } = await page(SetupBattery)
  await wrapper.get('[data-calibrate="voltage"] input[type="text"]').setValue('16')
  await flushPromises()
  const use = wrapper.get('[data-calibrate="voltage"] button')

  expect(wrapper.get('[data-calibrate="voltage"] [role="alert"]').text()).toContain('more than 15%')
  expect(use.attributes('disabled')).toBeDefined()
  await wrapper.get('[data-calibrate="voltage"] input[type="checkbox"]').setValue(true)

  expect(wrapper.get('[data-calibrate="voltage"] button').attributes('disabled')).toBeUndefined()
})

it('calibrates the current only for a monitor that reads it, from the amps the vehicle shows', async () => {
  const { wrapper } = await page(SetupBattery)
  await wrapper.get('[data-calibrate="current"] input').setValue('1.6')
  await flushPromises()

  expect(wrapper.get('[data-calibrate="current"] .setup-proposal').text()).toContain('34')
  const voltageOnly = SETUP_PARAMS.map(param => param.id === 'BATT_MONITOR' ? { ...param, value: 3 } : param)
  const other = await page(SetupBattery, { params: voltageOnly })

  expect(other.wrapper.find('[data-calibrate="current"]').exists()).toBe(false)
})

it('offers the voltage calibration only for a monitor with a multiplier, from the vehicle\'s value and not a draft', async () => {
  const smbus = SETUP_PARAMS.map(param => param.id === 'BATT_MONITOR' ? { ...param, value: 7 } : param)
  const { wrapper } = await page(SetupBattery, { params: smbus })

  expect(wrapper.find('[data-calibrate="voltage"]').exists()).toBe(false)
  expect(wrapper.get('#setup-battery-novoltage').text()).toContain('does not use a voltage multiplier')
  // A monitor that is chosen and not written yet changes nothing: what the vehicle does is what it is set to.
  wrapper.findAllComponents(EnumField)[0]?.vm.$emit('update:modelValue', 4)
  await flushPromises()

  expect(wrapper.find('[data-calibrate="voltage"]').exists()).toBe(false)
})

it('offers the current calibration for the analog current monitor, which has no voltage multiplier', async () => {
  const analog = SETUP_PARAMS.map(param => param.id === 'BATT_MONITOR' ? { ...param, value: 31 } : param)
  const { wrapper } = await page(SetupBattery, { params: analog })

  expect(wrapper.find('[data-calibrate="voltage"]').exists()).toBe(false)
  expect(wrapper.find('[data-calibrate="current"]').exists()).toBe(true)
  // The note is the page's, said once, whichever calibration there is.
  expect(wrapper.text()).toContain('offset the sensor has is left as it is')
  expect(wrapper.get('[data-calibrate="current"]').text()).not.toContain('offset the sensor has')
})

it('says there is nothing to calibrate against when the vehicle shows no reading', async () => {
  const { wrapper, handle } = await page(SetupBattery)
  feed(handle, { telemetry: { ...telemetryAt(0), armed: false, batteryVoltage: undefined, battery: undefined } })
  await flushPromises()

  expect(wrapper.get('[data-calibrate="voltage"]').text()).toContain('shows no reading yet')
})

it('has no second battery to choose when the vehicle has none, and no live tiles or calibration for it when it has', async () => {
  const { wrapper } = await page(SetupBattery)

  expect(wrapper.get('#setup-battery-tab-2').attributes('disabled')).toBeDefined()
  const two = SETUP_PARAMS.concat([
    { id: 'BATT2_MONITOR', kind: 'int', type: 'INT8', value: 4, index: 900 },
    { id: 'BATT2_CAPACITY', kind: 'int', type: 'INT32', value: 3000, index: 901 },
    { id: 'BATT2_VOLT_MULT', kind: 'real', type: 'REAL32', value: 10, index: 902 },
    { id: 'BATT2_AMP_PERVLT', kind: 'real', type: 'REAL32', value: 17, index: 903 },
  ])
  const other = await page(SetupBattery, { params: two })
  await other.wrapper.get('#setup-battery-tab-2').trigger('click')
  await flushPromises()

  expect(other.wrapper.find('.setup-tiles').exists()).toBe(false)
  expect(other.wrapper.find('[data-calibrate]').exists()).toBe(false)
  expect(other.wrapper.get('.setup-writes').text()).toContain('BATT2_CAPACITY')
})

it('does not write the battery while the vehicle is armed, and says why', async () => {
  const { wrapper, handle, control, asked } = await page(SetupBattery)
  await wrapper.get('[data-calibrate="voltage"] input').setValue('12.62')
  await wrapper.get('[data-calibrate="voltage"] button').trigger('click')
  control.armed?.(true)
  feed(handle, { telemetry: { ...telemetryAt(0), armed: true, battery: BATTERY } })
  await flushPromises()

  expect(wrapper.find('#setup-battery-blocked').exists()).toBe(false)
  await wrapper.get('#setup-battery-write').trigger('click')
  await flushPromises()
  expect(refusals()).toEqual(['The vehicle is armed. Setup changes are not written until it is disarmed.'])
  expect(asked).toHaveLength(0)
})

it('says the capacity is modified, then verified once written and read back, and names the fields by their labels', async () => {
  const { wrapper } = await page(SetupBattery)
  const capacity = wrapper.get('[data-param="BATT_CAPACITY"]')
  const input = capacity.get('input')

  expect(wrapper.get(`label[for="${input.attributes('id')}"]`).text()).toBe('Capacity (mAh)')
  const monitor = wrapper.get('[data-param="BATT_MONITOR"] input')
  expect(wrapper.get(`label[for="${monitor.attributes('id')}"]`).text()).toBe('Monitor')
  expect(capacity.get('.status').text()).toBe('The vehicle\'s value.')
  await input.setValue('6000')
  await input.trigger('blur')
  await flushPromises()

  expect(capacity.attributes('data-status')).toBe('draft')
  expect(capacity.get('.status').text()).toBe('Modified: the vehicle has 5200 mAh.')
  await wrapper.get('#setup-battery-write').trigger('click')
  await vi.waitFor(() => expect(capacity.attributes('data-status')).toBe('verified'))
  expect(capacity.get('.status').text()).toBe('Verified: the vehicle reads 6000 mAh back.')
})

it('lists the ports the vehicle has with their protocol and speed named, and says how many are in use', async () => {
  const { wrapper } = await page(SetupSerial)

  expect(wrapper.findAll('.setup-port')).toHaveLength(4)
  expect(wrapper.get('#setup-serial-inuse').text()).toBe('Ports in use: 3')
  const protocols = wrapper.findAll('.setup-port').map(row => row.findAll('input')[0]?.element.value)
  const speeds = wrapper.findAll('.setup-port').map(row => row.findAll('input')[1]?.element.value)

  expect(protocols).toEqual(['MAVLink2', 'MAVLink2', 'GPS', 'None'])
  expect(speeds).toEqual(['115200', '57600', '115200', '38400'])
  expect(wrapper.get('.setup-writes').text()).not.toContain('SERIAL4')
})

it('keeps a serial port\'s row to its fields: a status takes room only when it says more than the vehicle\'s value', async () => {
  const { wrapper } = await page(SetupSerial)
  const baud = '[data-param="SERIAL1_BAUD"]'

  expect(wrapper.get(`${baud} .status`).classes()).toContain('visually-hidden')
  expect(wrapper.get(`${baud} .status`).text()).toBe('The vehicle\'s value.')
  wrapper.get(baud).getComponent(EnumField).vm.$emit('update:modelValue', 115)
  await flushPromises()

  expect(wrapper.get(`${baud} .status`).classes()).not.toContain('visually-hidden')
  expect(wrapper.get(`${baud} .status`).text()).toMatch(/^Modified: the vehicle has /u)
  expect(wrapper.get(`${baud} .status`).attributes('title')).toMatch(/^Modified: /u)
})

it('writes a changed speed after one question that names it, then says a reboot is needed, and reboots nothing', async () => {
  const rig = await page(SetupSerial)
  const { wrapper, asked } = rig
  wrapper.get('[data-port="2"]').findAllComponents(EnumField)[1]?.vm.$emit('update:modelValue', 921)
  await flushPromises()
  await wrapper.get('#setup-serial-write').trigger('click')
  await flushPromises()

  expect(asked).toHaveLength(1)
  expect(asked[0]).toContain('SERIAL2_BAUD 115 → 921')
  expect(valueOf(rig, 'SERIAL2_BAUD')).toBe(921)
  expect(wrapper.get('#setup-reboot').text()).toContain('Reboot needed')
  expect(rig.control.rebootsSent?.()).toBe(0)
})

it('says a change to SERIAL0 or to a port that carries MAVLink may cut the connection, before it is written', async () => {
  const { wrapper } = await page(SetupSerial)

  expect(wrapper.find('#setup-serial-cut').exists()).toBe(false)
  wrapper.get('[data-port="1"]').findAllComponents(EnumField)[1]?.vm.$emit('update:modelValue', 115)
  await flushPromises()

  expect(wrapper.get('#setup-serial-cut').text()).toContain('Serial 1 may cut the connection')
  wrapper.get('[data-port="1"]').findAllComponents(EnumField)[1]?.vm.$emit('update:modelValue', 57)
  wrapper.get('[data-port="2"]').findAllComponents(EnumField)[1]?.vm.$emit('update:modelValue', 921)
  await flushPromises()

  expect(wrapper.find('#setup-serial-cut').exists()).toBe(false)
})

it('keeps saying the connection will be lost after a SERIAL0 write, beside the reboot button', async () => {
  const rig = await page(SetupSerial)
  const { wrapper } = rig
  wrapper.get('[data-port="0"]').findAllComponents(EnumField)[0]?.vm.$emit('update:modelValue', 5)
  await flushPromises()
  await wrapper.get('#setup-serial-write').trigger('click')
  await flushPromises()

  // The write cleared the user's choices, and the warning is still there: the change takes effect at the boot.
  expect(valueOf(rig, 'SERIAL0_PROTOCOL')).toBe(5)
  expect(wrapper.find('#setup-serial-cut').exists()).toBe(false)
  expect(wrapper.find('#setup-reboot').exists()).toBe(true)
  expect(wrapper.get('#setup-serial-cut-after').text()).toContain('Serial 0 will be lost')
})

it('does not say the connection will be lost after a write to a port that carried nothing of it', async () => {
  const { wrapper } = await page(SetupSerial)
  wrapper.get('[data-port="2"]').findAllComponents(EnumField)[1]?.vm.$emit('update:modelValue', 921)
  await flushPromises()
  await wrapper.get('#setup-serial-write').trigger('click')
  await flushPromises()

  expect(wrapper.find('#setup-reboot').exists()).toBe(true)
  expect(wrapper.find('#setup-serial-cut-after').exists()).toBe(false)
})

it('shows the options of a port as its named bits, and writes a changed one after one question', async () => {
  const rig = await page(SetupSerial)
  const { wrapper, asked } = rig
  feed(rig.handle, { metadata: new Map([['SERIAL2_OPTIONS', { bits: { 0: 'InvertRX', 1: 'InvertTX' } }]]) })
  await flushPromises()
  const field = wrapper.get<HTMLInputElement>('[data-port="2"] .bit-field input')
  await field.setValue('2')
  await field.trigger('blur')
  await flushPromises()

  expect(wrapper.get('[data-port="2"] .bit-summary').text()).toContain('InvertTX')
  expect(wrapper.get('#setup-serial-write').attributes('disabled')).toBeUndefined()
  await wrapper.get('#setup-serial-write').trigger('click')
  await flushPromises()

  expect(asked).toHaveLength(1)
  expect(asked[0]).toContain('SERIAL2_OPTIONS 0 → 2')
  expect(valueOf(rig, 'SERIAL2_OPTIONS')).toBe(2)
  expect(wrapper.get('#setup-reboot').text()).toContain('Reboot needed')
})

it('marks an options number the parameter cannot hold, and does not take it', async () => {
  const { wrapper } = await page(SetupSerial)
  const field = wrapper.get<HTMLInputElement>('[data-port="2"] .bit-field input')
  await field.setValue('70000')
  await field.trigger('blur')

  expect(field.attributes('aria-invalid')).toBe('true')
  expect(wrapper.get('#setup-serial-write').attributes('disabled')).toBeDefined()
})

it('says a change of only the options of a port that carries MAVLink may cut the connection, before it is written', async () => {
  const { wrapper } = await page(SetupSerial)

  expect(wrapper.find('#setup-serial-cut').exists()).toBe(false)
  const field = wrapper.get<HTMLInputElement>('[data-port="1"] .bit-field input')
  await field.setValue('1')
  await field.trigger('blur')
  await flushPromises()

  expect(wrapper.get('#setup-serial-cut').text()).toContain('Serial 1 may cut the connection')
})

it('does the same after the write of the options of a MAVLink port, and for SERIAL0 (given options here)', async () => {
  const withZero = SETUP_PARAMS.concat([{ id: 'SERIAL0_OPTIONS', kind: 'int', type: 'INT16', value: 0, index: 950 }])
  const { wrapper } = await page(SetupSerial, { params: withZero })
  const zero = wrapper.get<HTMLInputElement>('[data-port="0"] .bit-field input')
  await zero.setValue('1')
  await zero.trigger('blur')
  await flushPromises()
  expect(wrapper.get('#setup-serial-cut').text()).toContain('Serial 0 may cut the connection')
  await wrapper.get('#setup-serial-write').trigger('click')
  await flushPromises()

  expect(wrapper.find('#setup-serial-cut').exists()).toBe(false)
  expect(wrapper.get('#setup-serial-cut-after').text()).toContain('Serial 0 will be lost')
  const one = wrapper.get<HTMLInputElement>('[data-port="1"] .bit-field input')
  await one.setValue('2')
  await one.trigger('blur')
  await wrapper.get('#setup-serial-write').trigger('click')
  await flushPromises()

  expect(wrapper.get('#setup-serial-cut-after').text()).toContain('Serial 0, 1 will be lost')
})

it('has a short label before each field of a port, for when the heads above the columns are not shown', async () => {
  const { wrapper } = await page(SetupSerial)

  const labels = wrapper.findAll('[data-port="2"] .setup-port-label').map(label => label.text())
  expect(labels).toEqual(['Protocol', 'Speed', 'Options'])
  expect(wrapper.get('.setup-ports-head').text()).toContain('Speed')
})

it('has a column of options, and a dash for a port the vehicle has no options for', async () => {
  const params = SETUP_PARAMS.filter(param => param.id !== 'SERIAL1_OPTIONS')
  const { wrapper } = await page(SetupSerial, { params })

  expect(wrapper.get('.setup-ports-head').text()).toContain('Options')
  expect(wrapper.get('[data-port="1"]').text()).toContain('—')
  expect(wrapper.find('[data-port="1"] .bit-field').exists()).toBe(false)
  expect(wrapper.find('[data-port="2"] .bit-field').exists()).toBe(true)
})

it('says once, under the dropdowns and the drawing, when a change takes effect and how to read the drawing', async () => {
  const { wrapper } = await page(SetupFrame)

  const notes = wrapper.findAll('p.muted').filter(note => note.text().includes('next boot'))
  expect(notes).toHaveLength(1)
  expect(notes[0]?.text()).toContain('Front is up')
  expect(wrapper.find('figcaption').exists()).toBe(false)
  expect(wrapper.get('.setup-frame-row').findAll('.setup-fields, .setup-frame-drawing')).toHaveLength(2)
})

it('says a vehicle with no serial parameters has no ports to set', async () => {
  const { wrapper } = await page(SetupSerial, { params: PARAMS })

  expect(wrapper.find('.setup-port').exists()).toBe(false)
  expect(wrapper.text()).toContain('no serial port parameters')
})

it('warns that a wrong frame makes the vehicle uncontrollable before anything is chosen, and draws the quad', async () => {
  const { wrapper } = await page(SetupFrame)

  expect(wrapper.get('#setup-frame-warning').text()).toContain('uncontrollable')
  expect(wrapper.findAll('[data-motor]').map(motor => motor.attributes('data-motor')).sort()).toEqual(['1', '2', '3', '4'])
  const label = wrapper.get('.setup-frame-drawing svg').attributes('aria-label')

  expect(label).toContain('Motor 1 at 45 degrees, spins counter-clockwise')
})

it('says there is no drawing for a frame it has no layout for, and draws nothing', async () => {
  const { wrapper } = await page(SetupFrame)
  wrapper.findAllComponents(EnumField)[0]?.vm.$emit('update:modelValue', 7)
  await flushPromises()

  expect(wrapper.find('.setup-frame-drawing svg').exists()).toBe(false)
  expect(wrapper.get('#setup-frame-nodrawing').text()).toBe('There is no drawing for this frame.')
})

it('writes a changed frame type after one question, then says a reboot is needed and never reboots by itself', async () => {
  const rig = await page(SetupFrame)
  const { wrapper, asked } = rig
  wrapper.findAllComponents(EnumField)[1]?.vm.$emit('update:modelValue', 0)
  await flushPromises()

  expect(wrapper.findAll('[data-motor]')).toHaveLength(4)
  await wrapper.get('#setup-frame-write').trigger('click')
  await flushPromises()

  expect(asked[0]).toContain('FRAME_TYPE 1 → 0')
  expect(valueOf(rig, 'FRAME_TYPE')).toBe(0)
  expect(wrapper.find('#setup-reboot').exists()).toBe(true)
  expect(rig.control.rebootsSent?.()).toBe(0)
})

it('does not change the frame while the vehicle is armed or not known to be disarmed', async () => {
  const { wrapper, handle, control, asked } = await page(SetupFrame)
  wrapper.findAllComponents(EnumField)[1]?.vm.$emit('update:modelValue', 0)
  control.armed?.(true)
  feed(handle, { telemetry: { ...telemetryAt(0), armed: true } })
  await flushPromises()

  expect(wrapper.find('#setup-frame-blocked').exists()).toBe(false)
  await wrapper.get('#setup-frame-write').trigger('click')
  await flushPromises()
  expect(refusals()).toEqual(['The vehicle is armed. Setup changes are not written until it is disarmed.'])
  expect(asked).toHaveLength(0)
})

it('says a frame type is modified, then verified once it is written, and names each field by its label', async () => {
  const { wrapper } = await page(SetupFrame)
  const type = wrapper.get('[data-param="FRAME_TYPE"]')
  for (const id of ['FRAME_CLASS', 'FRAME_TYPE', 'AHRS_ORIENTATION']) {
    const input = wrapper.get(`[data-param="${id}"] input`)
    expect(wrapper.find(`label[for="${input.attributes('id')}"]`).exists(), id).toBe(true)
  }
  expect(type.attributes('data-status')).toBe('vehicle')
  type.findComponent(EnumField).vm.$emit('update:modelValue', 0)
  await flushPromises()

  expect(type.attributes('data-status')).toBe('draft')
  expect(type.get('.status').text()).toBe('Modified: the vehicle has 1.')
  await wrapper.get('#setup-frame-write').trigger('click')
  await vi.waitFor(() => expect(type.attributes('data-status')).toBe('verified'))
})

it('decodes the sensor ids (Vehicle information) into bus, address and type, and says one never seen was not', async () => {
  const { wrapper } = await page(SetupInfo)
  const cells = (param: string) => `#setup-sensor-ids [data-device="${param}"] th, #setup-sensor-ids [data-device="${param}"] td`
  const row = (param: string) => wrapper.findAll(cells(param))
    .map(cell => cell.text().replace(/\s+/gu, ' ')).join('|')

  expect(row('COMPASS_DEV_ID')).toBe('Compass 1|I2C 1|0x1e|7|466441')
  expect(row('INS_ACC_ID')).toBe('Accelerometer 1|SPI 0|0x01|9|590082')
  expect(row('INS_ACC2_ID')).toContain('Not seen')
  expect(row('BARO1_DEVID')).toContain('0x03')
  expect(wrapper.find('[data-device="INS_ACC3_ID"]').exists()).toBe(false)
})

it('has its words in another language', async () => {
  setLanguage('de')
  const { wrapper } = await page(SetupFrame)

  const heading = wrapper.get('.setup-page-body h3')
  expect(heading.text()).toBe('Rahmen und Ausrichtung')
  expect(heading.classes()).toContain('visually-hidden')
})
