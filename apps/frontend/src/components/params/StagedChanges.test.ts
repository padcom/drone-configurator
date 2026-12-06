import { beforeEach, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { defineComponent, h } from 'vue'
import { PARAMS, VEHICLE } from '@/mock/fixtures'
import { mockBackend } from '@/mock/mock-backend'
import StagedChanges from './StagedChanges.vue'
import { feed, withI18n } from '@/testing/testing'
import { clearRefusals, refusals } from '@/testing/refusals'
import { useToasts } from '@/composables/toasts'
import { createConfigurator } from '@/composables/useConfigurator'

beforeEach(clearRefusals)

/**
 * The list on a fresh Configurator with the parameters downloaded and a vehicle connected, saying yes to every question.
 *
 * @returns the component and the Configurator
 */
async function listWith() {
  const handle = createConfigurator(mockBackend(), () => Promise.resolve(true))
  const wrapper = mount(StagedChanges, withI18n)
  await flushPromises()
  feed(handle, { params: PARAMS, list: 'complete', connection: { state: 'connected', vehicle: { ...VEHICLE } } })
  await wrapper.vm.$nextTick()

  return { wrapper, handle }
}

/**
 * Adds a change to the list.
 *
 * @param handle the Configurator
 * @param id the parameter
 * @param value the new value, as typed
 */
function add(handle: Awaited<ReturnType<typeof listWith>>['handle'], id: string, value: string): void {
  handle.parameters.select(id)
  handle.parameters.editDraft(value)
  handle.staged.sync()
}

it('shows nothing of its own when there are no changes, keeps its name for a screen reader, and cannot write', async () => {
  const { wrapper } = await listWith()

  expect(wrapper.find('h2').exists()).toBe(false)
  expect(wrapper.find('.staged-list').exists()).toBe(false)
  expect(wrapper.text()).toBe('Write 0 and verify')
  expect(wrapper.get('#staged').attributes('aria-label')).toBe('Changes to write')
  expect(wrapper.get('#write-staged').attributes('disabled')).toBeDefined()
  expect(wrapper.get('#write-staged').text()).toBe('Write 0 and verify')
})

it('lists each change with the value now and the value to write, and takes one out with Discard', async () => {
  const { wrapper, handle } = await listWith()
  add(handle, 'RTL_ALT', '1600')
  add(handle, 'BATT_LOW_VOLT', '11')
  await wrapper.vm.$nextTick()

  const rows = wrapper.findAll('.staged-row')
  expect(rows.map(row => row.get('.name').text())).toEqual(['RTL_ALT', 'BATT_LOW_VOLT'])
  expect(rows[0]?.get('.values').text()).toBe('1500 → 1600')
  expect(wrapper.find('h2').exists()).toBe(false)
  expect(wrapper.get('#write-staged').text()).toBe('Write 2 and verify')

  // A trash can on the right of the row, named for the parameter it takes out, with a tooltip; no word on it.
  const trash = rows[0]!.get('.discard')
  expect(trash.attributes('aria-label')).toBe('Discard RTL_ALT')
  expect(trash.attributes('title')).toBe('Discard RTL_ALT')
  expect(trash.text()).toBe('')
  expect(trash.find('svg path').attributes('d')).toBeDefined()
  expect(rows[1]!.get('.discard').attributes('aria-label')).toBe('Discard BATT_LOW_VOLT')

  await trash.trigger('click')

  expect(wrapper.findAll('.staged-row').map(row => row.get('.name').text())).toEqual(['BATT_LOW_VOLT'])
})

it('has the name of each change as a link that selects the parameter, showing the value queued for it to edit', async () => {
  const { wrapper, handle } = await listWith()
  add(handle, 'RTL_ALT', '1600')
  add(handle, 'BATT_LOW_VOLT', '11')
  await wrapper.vm.$nextTick()
  expect(handle.parameters.selected.value).toBe('BATT_LOW_VOLT')

  const link = wrapper.get('.staged-row .name')
  expect(link.element.tagName).toBe('BUTTON')
  await link.trigger('click')
  await flushPromises()

  expect(handle.parameters.selected.value).toBe('RTL_ALT')
  // Not the vehicle's 1500: what will be written, and the change stays until it is put back or discarded.
  expect(handle.parameters.draft.value).toBe('1600')
  expect(handle.staged.changes.value.map(change => change.id)).toEqual(['RTL_ALT', 'BATT_LOW_VOLT'])

  handle.parameters.editDraft('1500')
  handle.staged.sync()
  expect(handle.staged.changes.value.map(change => change.id)).toEqual(['BATT_LOW_VOLT'])
})

it('gives the focus to the trash can of the next row after a discard, else the previous, else the Value field', async () => {
  const handle = createConfigurator(mockBackend(), () => Promise.resolve(true))
  const page = defineComponent({ render: () => h('div', [h('input', { id: 'draft' }), h(StagedChanges)]) })
  const wrapper = mount(page, { ...withI18n, attachTo: document.body })
  await flushPromises()
  feed(handle, { params: PARAMS, list: 'complete', connection: { state: 'connected', vehicle: { ...VEHICLE } } })
  await wrapper.vm.$nextTick()
  add(handle, 'RTL_ALT', '1600')
  add(handle, 'BATT_LOW_VOLT', '11')
  add(handle, 'BATT_CAPACITY', '5300')
  await wrapper.vm.$nextTick()
  const focused = () => document.activeElement?.getAttribute('aria-label') ?? document.activeElement?.id

  expect(wrapper.findAll('.discard')).toHaveLength(3)
  // The middle one goes: the one under it takes the focus.
  await wrapper.findAll('.discard')[1]?.trigger('click')
  await flushPromises()
  expect(wrapper.findAll('.discard')).toHaveLength(2)
  expect(focused()).toBe('Discard BATT_CAPACITY')

  // The last one goes: the one above it.
  await wrapper.findAll('.discard')[1]?.trigger('click')
  await flushPromises()
  expect(focused()).toBe('Discard RTL_ALT')

  // The only one left goes: the Value field.
  await wrapper.get('.discard').trigger('click')
  await flushPromises()
  expect(focused()).toBe('draft')
  wrapper.unmount()
})

it('writes the changes on the button; a change read back leaves the list, and a toast says all were written', async () => {
  const { wrapper, handle } = await listWith()
  // This one needs a vehicle that answers: the simulated one is really connected.
  await handle.vehicle.connect({ transport: 'simulator' })
  await handle.parameters.refresh()
  const call = vi.spyOn(handle.staged, 'writeAll')
  add(handle, 'RTL_ALT', '1600')
  await wrapper.vm.$nextTick()

  await wrapper.get('#write-staged').trigger('click')
  await flushPromises()
  await wrapper.vm.$nextTick()

  expect(call).toHaveBeenCalledTimes(1)
  expect(wrapper.find('.staged-row').exists()).toBe(false)
  expect(wrapper.get('.staged-status[role="status"]').text()).toBe('')
  expect(useToasts().visible.value.map(toast => [toast.severity, toast.text]))
    .toContainEqual(['success', '1 written and read back.'])
  expect(wrapper.get('#write-staged').attributes('disabled')).toBeDefined()
  expect(wrapper.get('#write-staged').attributes('aria-keyshortcuts')).toBe('Control+Enter')
})

it('says in an alert that writing stopped, and marks the change that was not confirmed with a cross', async () => {
  const { wrapper, handle } = await listWith()
  add(handle, 'RTL_ALT', '1600')
  add(handle, 'BATT_LOW_VOLT', '11')
  handle.staged.results.value = [{ id: 'RTL_ALT', outcome: 'changed', detail: 'the vehicle reports 1599, not 1600' }]
  await wrapper.vm.$nextTick()

  expect(wrapper.get('.staged-row .line.error').text()).toBe('✕ the vehicle reports 1599, not 1600')
  // The live alert says which parameter and why (a value the vehicle changed says what it reports), then that the run stopped.
  expect(wrapper.get('.staged-status[role="alert"]').text())
    .toBe('RTL_ALT: the vehicle reports 1599, not 1600. Stopped there: the rest weren\'t written.')
  expect(wrapper.get('.staged-status[role="status"]').text()).toBe('')
  expect(wrapper.find('.staged-row.changed .discard').exists()).toBe(true)
  expect(wrapper.get('#write-staged').attributes('disabled')).toBeUndefined()
})

it('says in the alert that a write got no answer: which parameter, why, that its value is unknown, then it stopped', async () => {
  const { wrapper, handle } = await listWith()
  add(handle, 'RTL_ALT', '1600')
  add(handle, 'BATT_LOW_VOLT', '11')
  handle.staged.results.value = [{ id: 'RTL_ALT', outcome: 'failed', detail: 'TIMEOUT: no reply' }]
  await wrapper.vm.$nextTick()

  expect(wrapper.get('.staged-status[role="alert"]').text()).toBe(
    'RTL_ALT was not confirmed: TIMEOUT: no reply. Its value on the vehicle is unknown; download again to see it. '
    + 'Stopped there: the rest weren\'t written.',
  )
})

it('does not double the full stop when the reason ends with one', async () => {
  const { wrapper, handle } = await listWith()
  add(handle, 'RTL_ALT', '1600')
  handle.staged.results.value = [{ id: 'RTL_ALT', outcome: 'failed', detail: 'No reply from the vehicle. ' }]
  await wrapper.vm.$nextTick()

  const alert = wrapper.get('.staged-status[role="alert"]').text()
  expect(alert).toContain('RTL_ALT was not confirmed: No reply from the vehicle. Its value')
  expect(alert).not.toContain('..')

  handle.staged.results.value = [{ id: 'RTL_ALT', outcome: 'changed', detail: 'the vehicle reports 1599, not 1600.' }]
  await wrapper.vm.$nextTick()
  expect(wrapper.get('.staged-status[role="alert"]').text()).toMatch(/^RTL_ALT: the vehicle reports 1599, not 1600\. Stopped/u)
})

it('says in the alert how many were written and read back before the run stopped (they have left the list)', async () => {
  const { wrapper, handle } = await listWith()
  add(handle, 'RTL_ALT', '1600')
  handle.staged.results.value = [{ id: 'RTL_ALT', outcome: 'changed', detail: 'the vehicle reports 1599, not 1600' }]
  handle.staged.readBack.value = 2
  await wrapper.vm.$nextTick()

  expect(wrapper.get('.staged-status[role="alert"]').text())
    .toBe('2 written and read back. RTL_ALT: the vehicle reports 1599, not 1600. Stopped there: the rest weren\'t written.')
})

it('turns the run off while another write holds the lock (the single Write, a snapshot), and on again after', async () => {
  const { wrapper, handle } = await listWith()
  add(handle, 'RTL_ALT', '1600')
  await wrapper.vm.$nextTick()
  expect(wrapper.get('#write-staged').attributes('disabled')).toBeUndefined()

  const release = handle.parameters.lock.take()
  await wrapper.vm.$nextTick()
  expect(wrapper.get('#write-staged').attributes('disabled')).toBeDefined()
  release?.()
  await wrapper.vm.$nextTick()

  expect(wrapper.get('#write-staged').attributes('disabled')).toBeUndefined()
})

it('forgets the changes when the link is ended or another vehicle comes up, and keeps them across a resumed link', async () => {
  const { wrapper, handle } = await listWith()
  add(handle, 'RTL_ALT', '1600')
  feed(handle, { connection: { state: 'lost', vehicle: { ...VEHICLE } } })
  feed(handle, { connection: { state: 'connected', vehicle: { ...VEHICLE }, resumed: true } })
  await wrapper.vm.$nextTick()
  expect(handle.staged.changes.value).toHaveLength(1)

  feed(handle, { connection: { state: 'disconnected' } })
  await wrapper.vm.$nextTick()
  expect(handle.staged.changes.value).toEqual([])

  add(handle, 'RTL_ALT', '1700')
  feed(handle, { connection: { state: 'connected', vehicle: { ...VEHICLE } } })
  await wrapper.vm.$nextTick()
  expect(handle.staged.changes.value).toEqual([])
})

it('has its polite and its assertive region from the start, and refuses a write while the vehicle is not connected', async () => {
  const { wrapper, handle } = await listWith()
  add(handle, 'RTL_ALT', '1600')
  feed(handle, { connection: { state: 'lost', vehicle: { ...VEHICLE } } })
  await wrapper.vm.$nextTick()

  expect(wrapper.find('.staged-status[role="status"]').exists()).toBe(true)
  expect(wrapper.find('.staged-status[role="alert"]').exists()).toBe(true)
  // The button stays on (the vehicle's state never turns it off); pressing it says why, and writes nothing.
  expect(wrapper.get('#write-staged').attributes('disabled')).toBeUndefined()
  await wrapper.get('#write-staged').trigger('click')
  await flushPromises()
  expect(refusals()).toEqual(['No vehicle is connected.'])
  expect(handle.staged.pending()).toHaveLength(1)
})
