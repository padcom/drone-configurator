// Setup › Devices against the mock backend: the list of devices with whether each is set up (the GPS with its fix), and the GPS
// in detail (#106): each unit's live state and where it is connected, its type and antenna position, two units, turning it on and
// off, the names of an older firmware, and the write (one question, read back; refused while the vehicle is armed).
import { afterEach, expect, it, vi } from 'vitest'
import { type VueWrapper, flushPromises, mount } from '@vue/test-utils'
import { createMemoryHistory } from 'vue-router'
import { defineComponent, h } from 'vue'
import EnumField from '@/components/fields/EnumField.vue'
import { createConfigurator } from '@/composables/useConfigurator'
import type { Param } from '@/generated/app'
import { i18n, setLanguage } from '@/i18n/i18n'
import { SETUP_PARAMS, telemetryAt } from '@/mock/fixtures'
import { type MockControl, mockBackend } from '@/mock/mock-backend'
import { createAppRouter } from '@/router'
import { clearRefusals, refusals } from '@/testing/refusals'
import { feed } from '@/testing/testing'
import SetupDevices from './SetupDevices.vue'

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

/**
 * The parameters of the vehicle that was set up, with some changed.
 *
 * @param changed the values to change
 * @returns them
 */
function paramsWith(changed: Record<string, number>): Param[] {
  return SETUP_PARAMS.map(param => (param.id in changed ? { ...param, value: changed[param.id]! } : param))
}

/**
 * The page over a connected simulated vehicle, disarmed, its parameters read.
 *
 * @param params the vehicle's parameters
 * @returns the page and what drives it
 */
async function page(params: Param[] = SETUP_PARAMS): Promise<Rig> {
  const control: MockControl = {}
  const asked: string[] = []
  const handle = createConfigurator(mockBackend({ telemetryMs: 600_000, params, control }), question => {
    asked.push(question)

    return Promise.resolve(true)
  })
  control.armed?.(false)
  await handle.vehicle.connect({ transport: 'simulator' })
  feed(handle, { telemetry: { ...telemetryAt(0), armed: false } })
  await vi.waitFor(() => expect(handle.parameters.list.value).toBe('complete'))
  const router = createAppRouter(createMemoryHistory(), () => 0)
  await router.push('/setup/home')
  await router.isReady()
  mounted = mount(defineComponent({ render: () => h(SetupDevices) }), { global: { plugins: [i18n, router] } })
  await flushPromises()

  return { wrapper: mounted, handle, control, asked }
}

/**
 * The cells of a GPS unit, as label: value.
 *
 * @param wrapper the page
 * @param unit 1 or 2
 * @returns them
 */
function cells(wrapper: VueWrapper, unit: number): string[] {
  return wrapper.findAll(`[data-gps="${unit}"] .kit-stat`)
    .map(cell => `${cell.get('.label').text()}: ${cell.get('.value').text()}`)
}

/**
 * The type field of a GPS unit.
 *
 * @param wrapper the page
 * @param unit 1 or 2
 * @returns it
 */
function typeField(wrapper: VueWrapper, unit: number) {
  return wrapper.get(`[data-gps="${unit}"]`).findAllComponents(EnumField)[0]!
}

it('lists the devices with whether each is set up, the GPS first and chosen, with its fix', async () => {
  const { wrapper } = await page()
  const rows = wrapper.findAll('.setup-device')
    .map(row => `${row.get('.setup-device-name').text()} · ${row.get('.setup-device-status').text()}`)

  expect(rows).toEqual([
    'GPS · 3D fix, satellites: 12',
    'Rangefinder · Not set up',
    'Optical flow · Not set up',
    'Gimbal · Not set up',
    'Camera · Not set up',
    'ADS-B receiver · Not set up',
    'Landing gear and relays · Not set up',
  ])
  expect(wrapper.get('[data-device="gps"]').attributes('aria-current')).toBe('true')
  expect(wrapper.get('[data-device="gps"]').classes()).toContain('on')
  expect(wrapper.get('[data-device="flow"]').classes()).toContain('off')
})

it('shows the first GPS live and where it is connected, and the second as None', async () => {
  const { wrapper } = await page()

  expect(cells(wrapper, 1)).toEqual([
    'Fix: 3D fix', 'Satellites: 12', 'HDOP: 0.9', 'Accuracy: 1.2 m', 'Connected to: Serial port 2',
  ])
  expect(typeField(wrapper, 1).props('modelValue')).toBe(1)
  expect(typeField(wrapper, 2).props('modelValue')).toBe(0)
  expect(cells(wrapper, 2)).toEqual([])
  // two units are not set up: no choice of which is used
  expect(wrapper.find('.setup-gps-two').exists()).toBe(false)
})

it('says a DroneCAN GPS is on the node the autopilot found, and that none was found yet before it has', async () => {
  const found = await page(paramsWith({ GPS1_TYPE: 9, GPS1_CAN_NODEID: 125 }))
  expect(cells(found.wrapper, 1).at(-1)).toBe('Connected to: DroneCAN node 125')
  found.wrapper.unmount()

  const waiting = await page(paramsWith({ GPS1_TYPE: 9, GPS1_CAN_NODEID: 0 }))
  expect(cells(waiting.wrapper, 1).at(-1)).toBe('Connected to: DroneCAN, no node found yet')
})

it('says nothing came from a GPS whose report is old', async () => {
  const { wrapper, handle } = await page()
  feed(handle, { telemetry: { ...telemetryAt(0), armed: false, gps: { fixType: 3, satellites: 9, ageMs: 4000 } } })
  await flushPromises()

  expect(cells(wrapper, 1)[0]).toBe('Fix: No data from it yet')
  expect(wrapper.get('[data-device="gps"] .setup-device-status').text()).toBe('No data from it yet')
})

it('sets up a second GPS: its own live state, which is used, and one write with one question, read back', async () => {
  const { wrapper, handle, asked } = await page()
  typeField(wrapper, 2).vm.$emit('update:modelValue', 2)
  await flushPromises()

  expect(wrapper.find('.setup-gps-two').exists()).toBe(true)
  expect(wrapper.get('.setup-writes').text()).toBe('GPS2_TYPE')
  const gps2 = { fixType: 6, satellites: 21, hdop: 0.7, accuracy: 0.02, ageMs: 100 }
  feed(handle, { telemetry: { ...telemetryAt(0), armed: false, gps2 } })
  await flushPromises()
  expect(cells(wrapper, 2)).toEqual([
    'Fix: RTK fixed', 'Satellites: 21', 'HDOP: 0.7', 'Accuracy: 0.02 m', 'Connected to: No serial port is set to GPS',
  ])

  await wrapper.get('#setup-devices-write').trigger('click')
  await vi.waitFor(() => expect(wrapper.get('#setup-devices-status').text()).toBe('Written and read back'))
  expect(asked[0]).toContain('GPS2_TYPE 0 → 2')
  expect(handle.parameters.params.value.find(param => param.id === 'GPS2_TYPE')?.value).toBe(2)
})

it('turns the GPS off (both units None) and on again (the first found by itself), each written from the side panel', async () => {
  const { wrapper, asked } = await page()
  await wrapper.get('#setup-device-toggle').trigger('click')
  await flushPromises()

  expect(wrapper.get('#setup-device-off').text()).toContain('Not set up on this vehicle')
  expect(wrapper.get('#setup-device-off a').text()).toBe('Choose its serial port')
  expect(wrapper.get('[data-device="gps"] .setup-device-status').text()).toBe('Not set up')
  expect(wrapper.get('.setup-writes').text()).toBe('GPS1_TYPE')

  await wrapper.get('#setup-device-toggle').trigger('click')
  await flushPromises()
  // back to what the vehicle has: nothing to write
  expect(wrapper.find('#setup-device-off').exists()).toBe(false)
  expect(asked).toHaveLength(0)
})

it('takes the names of an older firmware (GPS_TYPE, GPS_TYPE2) when the vehicle has them', async () => {
  const renamed: Record<string, string> = { GPS1_TYPE: 'GPS_TYPE', GPS2_TYPE: 'GPS_TYPE2', GPS1_CAN_NODEID: 'GPS_CAN_NODEID1' }
  const old = SETUP_PARAMS.filter(param => !param.id.startsWith('GPS1_POS') && !param.id.startsWith('GPS2_POS'))
    .map(param => (param.id in renamed ? { ...param, id: renamed[param.id]! } : param))
  const { wrapper } = await page(old)
  typeField(wrapper, 1).vm.$emit('update:modelValue', 9)
  await flushPromises()

  expect(wrapper.get('.setup-writes').text()).toBe('GPS_TYPE')
})

it('says where the settings of a device that is not set up here yet are', async () => {
  const { wrapper } = await page()
  await wrapper.get('[data-device="rangefinder"]').trigger('click')

  expect(wrapper.get('[data-device="rangefinder"]').attributes('aria-current')).toBe('true')
  expect(wrapper.get('.setup-device-title').text()).toBe('Rangefinder')
  expect(wrapper.get('#setup-device-elsewhere').text()).toBe('Its settings are on the Parameters page: RNGFND1_TYPE.')
})

it('does not write while the vehicle is armed: Write says why in an error toast', async () => {
  const { wrapper, handle, control, asked } = await page()
  typeField(wrapper, 1).vm.$emit('update:modelValue', 9)
  control.armed?.(true)
  feed(handle, { telemetry: { ...telemetryAt(0), armed: true } })
  await flushPromises()
  await wrapper.get('#setup-devices-write').trigger('click')
  await flushPromises()

  expect(refusals()).toEqual(['The vehicle is armed. Setup changes are not written until it is disarmed.'])
  expect(asked).toHaveLength(0)
})
