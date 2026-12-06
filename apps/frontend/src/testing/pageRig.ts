// What a test of a page does before it looks at the page: the app connected to the mock's simulated vehicle, known to be
// disarmed, its parameters downloaded; and a router at the page's address. (Pages that need another start keep their own.)
import { expect, vi } from 'vitest'
import { type Router, createMemoryHistory } from 'vue-router'
import type { ConfiguratorHandle } from '@/composables/useConfigurator'
import { telemetryAt } from '@/mock/fixtures'
import type { MockControl } from '@/mock/mock-backend'
import { createAppRouter } from '@/router'
import { feed } from './testing'

/**
 * Connects the app to the mock's simulated vehicle, disarmed (its heartbeat says so), and waits for the parameters.
 *
 * @param handle the app
 * @param control the mock's controls
 */
export async function connectDisarmed(handle: ConfiguratorHandle, control: MockControl): Promise<void> {
  control.armed?.(false)
  await handle.vehicle.connect({ transport: 'simulator' })
  feed(handle, { telemetry: { ...telemetryAt(0), armed: false } })
  await vi.waitFor(() => expect(handle.parameters.list.value).toBe('complete'))
}

/**
 * The app's router, at an address.
 *
 * @param path the address
 * @returns the router, ready
 */
export async function routerAt(path: string): Promise<Router> {
  const router = createAppRouter(createMemoryHistory(), () => 0)
  await router.push(path)
  await router.isReady()

  return router
}
