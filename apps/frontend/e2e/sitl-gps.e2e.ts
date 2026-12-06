// The GPS on Setup › Devices (#106) against ArduPilot SITL (Copter over TCP) in the real window with the real backend: the page
// shows the GPS the vehicle has configured, with the fix and satellites it reports (GPS_RAW_INT), and a simulated failure (the
// simulated receiver turned off: SIM_GPS1_ENABLE 0) shows as the fix lost, on the page and in the list of devices. Nothing is
// written to the vehicle.
import { afterAll, beforeAll, expect, it } from 'vitest'
import { chooseConnection, clickConnect, showScreen } from './click'
import { type E2eApp, launchApp } from './launch'
import { type Sitl, startSitl } from './sitl'
import { describeSitl } from './sitl-suite'

/** How long a connection, the parameters or a fix may take. */
const WAIT_MS = 120_000
/** What the first unit's Fix cell says when it has a fix: a 2D or 3D fix, or better. */
const FIXED = /^(?:2D fix|3D fix|DGPS fix|RTK float|RTK fixed)$/u
/** What it says once the receiver is gone: no GPS, no fix, or nothing heard from it. */
const LOST = /^(?:No GPS|No fix|No data from it yet)$/u

let sitl: Sitl | undefined
let app: E2eApp | undefined

/**
 * The window.
 *
 * @returns the app
 * @throws {Error} before it has started
 */
function window(): E2eApp {
  if (!app) {
    throw new Error('the app has not started')
  }

  return app
}

/**
 * Where a cell of the first GPS unit is, by its label.
 *
 * @param label the cell's label
 * @returns an expression of the page for the cell's value
 */
function cell(label: string): string {
  return `[...document.querySelectorAll('[data-gps="1"] .kit-stat')]
    .find(one => one.querySelector('.label')?.textContent === '${label}')?.querySelector('.value')?.textContent ?? ''`
}

/** Starts SITL and the app, connects, waits for the parameters, and opens Setup › Devices. */
async function startAll(): Promise<void> {
  sitl = await startSitl({ vehicle: 'copter' })
  app = await launchApp()
  await app.waitForText('#connection', 'disconnected')
  await chooseConnection(app, { transport: 'tcp', host: sitl.endpoint.host, port: String(sitl.endpoint.port) })
  await clickConnect(app)
  await app.waitForText('#connection', 'connected · system', WAIT_MS)
  await showScreen(app, 'parameters')
  await app.waitForText('#list-status', /^\d+ parameters$/u, WAIT_MS)
  await showScreen(app, 'setup')
  await app.waitFor(`document.querySelector('a[href="#/setup/devices"]') !== null`, WAIT_MS)
  await app.click('a[href="#/setup/devices"]')
  await app.waitFor(`document.querySelector('[data-gps="1"]') !== null`, WAIT_MS)
}

/** Stops what was started. */
async function stopAll(): Promise<void> {
  try {
    await app?.close()
  } finally {
    await sitl?.stop()
  }
}

/** The GPS SITL has configured: set up, with a fix and satellites, and the list says so. */
async function reportsTheConfiguredGps(): Promise<void> {
  await window().waitFor(`${FIXED}.test(${cell('Fix')})`, WAIT_MS)
  const satellites = Number(await window().evaluate<string>(cell('Satellites')))
  const where = await window().evaluate<string>(cell('Connected to'))
  console.info(`SITL's GPS 1: ${await window().evaluate<string>(cell('Fix'))}, ${satellites} satellites, ${where}`)

  expect(satellites).toBeGreaterThan(0)
  expect(where).not.toBe('Off')
  expect(await window().text('[data-device="gps"] .setup-device-status')).toMatch(/satellites: \d+$/u)
  expect(await window().evaluate<string | null>(`document.querySelector('[data-device="gps"]').getAttribute('aria-current')`))
    .toBe('true')
}

/** The simulated receiver turned off: the fix is lost, on the page and in the list. */
async function showsAFailure(): Promise<void> {
  await sitl?.setParam('SIM_GPS1_ENABLE', 0)
  await window().waitFor(`${LOST}.test(${cell('Fix')})`, WAIT_MS)

  expect(await window().text('[data-device="gps"] .setup-device-status')).not.toMatch(FIXED)
}

describeSitl('the GPS on Setup › Devices against SITL', () => {
  beforeAll(startAll, 240_000)
  afterAll(stopAll)

  it('shows the GPS SITL has configured, with its fix and satellites', reportsTheConfiguredGps, WAIT_MS + 30_000)
  it('shows a simulated failure of the GPS as the fix lost', showsAFailure, WAIT_MS + 30_000)
})
