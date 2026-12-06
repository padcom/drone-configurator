import { setTimeout as sleep } from 'node:timers/promises'
import type { E2eApp } from 'pikoc-desktop'
import { ARMED_LINE, UNKNOWN_LINE } from '../src/i18n/questionLines'

const ATTEMPTS = 3
const NOTICED_WITHIN_MS = 3000

/**
 * Brings a link into view and lets the layout settle before it is clicked: a line of text that appears over the screen (the
 * connection's "reconnected to the same vehicle", say) moves the rail by a line, and a click at a place read a moment before
 * lands on the item beside the one meant (issue #343: the page was on Setup, next to Parameters).
 *
 * @param app the running app
 * @param link a selector for the link
 */
async function settleAt(app: E2eApp, link: string): Promise<void> {
  await app.evaluate(`(() => {
    document.querySelector(${JSON.stringify(link)})?.scrollIntoView({ block: 'nearest' })
    return new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)))
  })()`)
}

/**
 * What the page looks like when the Connect dialog did not open after the last click: the address, whether a dialog or
 * the button that opens it is there, and where the button was.
 *
 * @param app the running app
 * @returns a line of text for the failure message
 */
async function describeOpening(app: E2eApp): Promise<string> {
  try {
    return await app.evaluate<string>(`JSON.stringify((() => {
      const box = document.querySelector('#open-connect')?.getBoundingClientRect()
      return {
        hash: location.hash,
        dialogs: document.querySelectorAll('dialog').length,
        button: box && [box.left, box.top, box.width, box.height].map(Math.round),
        connection: document.querySelector('#connection')?.innerText,
        hidden: document.hidden,
      }
    })())`)
  } catch (error) {
    return `(the page could not be read: ${String(error)})`
  }
}

/**
 * Clicks the top bar's vehicle cell until the Connect dialog is open: a click through DevTools can occasionally land and do
 * nothing, right after the window opens (as Connect's and the navigation's can), so a click that did not open it is made
 * again. The last attempt waits as long as a slow machine needs, and fails with the reason.
 *
 * @param app the running app
 * @param isOpen a page expression that is true once the dialog is open
 * @param left how many attempts remain
 */
async function clickOpenUntilOpen(app: E2eApp, isOpen: string, left: number): Promise<void> {
  await settleAt(app, '#open-connect')
  await app.click('#open-connect')

  if (left === 1) {
    await app.waitFor(isOpen).catch(async (error: unknown) => {
      throw new Error(`${String(error)}\n${await describeOpening(app)}`, { cause: error })
    })

    return
  }
  try {
    await app.waitFor(isOpen, NOTICED_WITHIN_MS)
  } catch {
    // Not noticed: click again.
    await clickOpenUntilOpen(app, isOpen, left - 1)
  }
}

/**
 * Opens the Connect dialog from the top bar's vehicle cell, unless it is open already.
 *
 * @param app the running app
 */
export async function openConnect(app: E2eApp): Promise<void> {
  const isOpen = 'document.querySelector(\'#connect-button\') !== null'
  if (!await app.evaluate<boolean>(isOpen)) {
    await clickOpenUntilOpen(app, isOpen, ATTEMPTS)
  }
}

/** What to connect to: the kind of link and, for UDP and TCP, where. */
export interface Target {
  /** The kind of link (the contract's): `udp`, `udp-client`, `tcp`, `tcp-server`, `serial` or `simulator`. */
  transport: string
  /** The host of a UDP or TCP link; for one that listens, `0.0.0.0` chooses every interface and anything else none. */
  host?: string
  /** The port of a UDP or TCP link. */
  port?: string
}

/** The tab of each kind of link that is not a tab's own name (#197). */
const TAB_OF: Readonly<Record<string, string>> = { 'udp-client': 'udp', 'tcp-server': 'tcp' }

/** The kinds of link on which the app listens: they take no host, only whether every interface listens. */
const LISTENING = new Set(['udp', 'tcp-server'])

/**
 * Ticks or clears "Listen on every network interface".
 *
 * @param app the running app
 * @param on whether it should be ticked
 */
async function setEverywhere(app: E2eApp, on: boolean): Promise<void> {
  const ticked = await app.evaluate<boolean>(`document.querySelector('#all-interfaces').checked`)
  if (ticked !== on) {
    await app.click('label:has(#all-interfaces)')
  }
}

/**
 * Fills in where a UDP or TCP link goes, or where the app listens.
 *
 * @param app the running app
 * @param target what to connect to, with its host and port
 */
async function fillAddress(app: E2eApp, target: Required<Target>): Promise<void> {
  if (LISTENING.has(target.transport)) {
    await setEverywhere(app, target.host === '0.0.0.0')
  } else {
    await app.fill('#host', target.host)
  }
  await app.fill('#port', target.port)
}

/**
 * Chooses the tab of a kind of link and, for UDP and TCP, its way round.
 *
 * @param app the running app
 * @param transport the kind of link
 */
async function chooseTab(app: E2eApp, transport: string): Promise<void> {
  const tab = TAB_OF[transport] ?? transport
  await app.click(`#transport-${tab}`)

  if (tab === 'udp' || tab === 'tcp') {
    await app.click(`#link-role label:has(input[value="${transport}"])`)
  }
}

/**
 * Opens the Connect dialog and fills it in: the tab, the way round of UDP and TCP, and the host and port when there are any.
 * It does not press Connect.
 *
 * @param app the running app
 * @param target what to connect to
 */
export async function chooseConnection(app: E2eApp, target: Target): Promise<void> {
  await openConnect(app)
  await chooseTab(app, target.transport)
  const { host, port } = target
  if (host !== undefined && port !== undefined) {
    await fillAddress(app, { ...target, host, port })
  }
}

/**
 * Clicks Connect once, and waits to see whether the page reacted.
 *
 * @param app the running app
 * @param changed a page expression that is true once `#connection` shows something new
 * @returns true if the click had an effect
 */
async function clickOnce(app: E2eApp, changed: string): Promise<boolean> {
  await app.evaluate('new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)))')
  await openConnect(app)
  await app.click('#connect-button')

  try {
    await app.waitFor(changed, NOTICED_WITHIN_MS)

    return true
  } catch {
    // Not noticed: the caller clicks again.
    return false
  }
}

/**
 * Clicks Connect, one attempt after the other, until the page reacts or the attempts are used up. A click that
 * had an effect is never repeated.
 *
 * @param app the running app
 * @param changed a page expression that is true once `#connection` shows something new
 * @param left how many attempts remain
 * @returns true if one of them had an effect
 */
async function clickUntilNoticed(app: E2eApp, changed: string, left: number): Promise<boolean> {
  if (left === 0) {
    return false
  }

  return (await clickOnce(app, changed)) || clickUntilNoticed(app, changed, left - 1)
}

/**
 * What the navigation looks like, for a click that did not take the page where it was meant to (issue #343): the address, the
 * link that is current, where the link was, and what was at the middle of it (tag, id, class, href).
 *
 * @param app the running app
 * @param link a selector for the link
 * @returns a line of text for the failure message
 */
async function describeNavigation(app: E2eApp, link: string): Promise<string> {
  try {
    return await app.evaluate<string>(`JSON.stringify((() => {
      const box = document.querySelector(${JSON.stringify(link)})?.getBoundingClientRect()
      // What is at the middle of the link, where the click lands: the link itself, or something that covers it.
      const over = box && document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2)
      return {
        hash: location.hash,
        over: over && [over.tagName, over.id, over.className.toString(), over.getAttribute('href')],
        current: document.querySelector('nav [aria-current="page"]')?.getAttribute('href'),
        link: box && [box.left, box.top, box.width, box.height].map(Math.round),
        railScroll: document.querySelector('nav.rail')?.scrollTop,
        connection: document.querySelector('#connection')?.innerText,
      }
    })())`)
  } catch (error) {
    return `(the page could not be read: ${String(error)})`
  }
}

/**
 * Clicks a navigation link until the page reacts: a click through DevTools can occasionally land and do nothing (the
 * same as Connect's, above), and a second click on a link that did work only goes to the screen already shown. The last
 * attempt waits as long as a slow machine needs, and fails with the reason.
 *
 * @param app the running app
 * @param link a selector for the link
 * @param shown a page expression that is true once the link's screen is the one shown
 * @param left how many attempts remain
 */
async function clickLinkUntilShown(app: E2eApp, link: string, shown: string, left: number): Promise<void> {
  await settleAt(app, link)
  await app.click(link)

  if (left === 1) {
    await app.waitFor(shown).catch(async (error: unknown) => {
      throw new Error(`${String(error)}\n${await describeNavigation(app, link)}`, { cause: error })
    })

    return
  }
  try {
    await app.waitFor(shown, NOTICED_WITHIN_MS)
  } catch {
    // Not noticed: click again.
    await clickLinkUntilShown(app, link, shown, left - 1)
  }
}

/**
 * Opens a screen from the navigation, and waits until its link says it is the one shown. (The application starts on
 * Flight data; the screens are loaded when first asked for.)
 *
 * @param app the running app
 * @param id the screen: `flight`, `parameters` and so on (the last part of its address)
 */
export async function showScreen(app: E2eApp, id: string): Promise<void> {
  const link = `nav a[href="#/${id}"]`

  await clickLinkUntilShown(app, link, `document.querySelector('${link}').getAttribute('aria-current') === 'page'`, ATTEMPTS)
}

/**
 * Opens a page of Setup from its list, and waits until its link says it is the one shown. The list is there once the
 * parameters are read (the overview has its step cards then, and the other pages their list): it is waited for first.
 *
 * @param app the running app
 * @param page the page: `frame`, `accel` and so on (the last part of its address)
 */
export async function showSetupPage(app: E2eApp, page: string): Promise<void> {
  const link = `a[href="#/setup/${page}"]`

  await app.waitFor(`document.querySelector('${link}') !== null`, 120_000)
  await clickLinkUntilShown(app, link, `document.querySelector('${link}')?.getAttribute('aria-current') === 'page'`, ATTEMPTS)
}

/**
 * Turns the setting "Show parameter groups" on through the Settings screen (it is off by default: the group list and the stars
 * are not there until it is), and goes back to the Parameters screen.
 *
 * @param app the running app
 */
export async function showGroups(app: E2eApp): Promise<void> {
  await showScreen(app, 'settings')
  await app.waitFor(`document.querySelector('#show-groups') !== null`)

  if (!(await app.evaluate<boolean>(`document.querySelector('#show-groups').getAttribute('aria-checked') === 'true'`))) {
    await app.click('#show-groups')
  }
  await app.waitFor(`document.querySelector('#show-groups').getAttribute('aria-checked') === 'true'`)
  await showScreen(app, 'parameters')
  await app.waitFor(`document.querySelector('.param-groups') !== null`)
}

/**
 * Opens the Filters panel of the Parameters screen's toolbar ("Modified from default", the View), unless it is open: its controls
 * are in the page only while it is.
 *
 * @param app the running app
 */
export async function showFilters(app: E2eApp): Promise<void> {
  const open = `document.querySelector('#param-filters .panel') !== null`
  if (!await app.evaluate<boolean>(open)) {
    await app.click('#param-filters > .trigger')
  }
  await app.waitFor(open)
}

/**
 * Opens the Snapshot panel of the Parameters screen's toolbar (Save and Load snapshot, the comparisons with a file and with the
 * defaults), unless it is open: its buttons are in the page only while it is.
 *
 * @param app the running app
 */
export async function showSnapshotTools(app: E2eApp): Promise<void> {
  const open = `document.querySelector('#param-files .panel') !== null`
  if (!await app.evaluate<boolean>(open)) {
    await app.click('#param-files > .trigger')
  }
  await app.waitFor(open)
}

/** How long the page ignores presses on a confirmation after it appears (IGNORE_MS in src/lib/app/safety.ts), and a margin. */
const CONFIRMATION_ARMS_MS = 400 + 150

/**
 * Answers the open confirmation of a parameter write yes, the way a user does: by pressing Write (after the moment in
 * which the page ignores presses). A write is not held, the vehicle's read-back is what makes it safe; a test that
 * needs a hold (arming, an emergency stop) holds the button down itself.
 *
 * @param app the running app
 */
export async function confirmWrite(app: E2eApp): Promise<void> {
  await app.waitFor('document.querySelector(\'#confirm-yes\') !== null')
  await sleep(CONFIRMATION_ARMS_MS)
  await app.click('#confirm-yes')
  await app.waitFor('document.querySelector(\'#confirm\') === null')
}

/**
 * Makes sure a parameter's row is in the page. Only the rows in view are drawn (a vehicle's list is some 1400), so a row far
 * down is not there to be pressed or read: the search narrows the list to it, as a user does. A short list has every row
 * and is left as it is.
 *
 * @param app the running app
 * @param id the parameter's name
 */
export async function showParameter(app: E2eApp, id: string): Promise<void> {
  const row = `document.querySelector('tr[data-id="${id}"]') !== null`
  if (!await app.evaluate<boolean>(row)) {
    await app.fill('#filter', id)
  }
  await app.waitFor(row)
}

/**
 * Takes the search away, so that the list is whole again (the line under it says "N parameters", not "1 of N").
 *
 * @param app the running app
 */
export async function showAllParameters(app: E2eApp): Promise<void> {
  if (await app.evaluate<boolean>(`document.querySelector('#filter').value !== ''`)) {
    await app.fill('#filter', '')
  }
}

/**
 * Queues a value for a parameter the way a user does: presses its row, types the value and settles it (`fill` sends the
 * `input` and the `change` of Enter or leaving the field), and waits until the changes list shows it (from → to).
 *
 * @param app the running app
 * @param id the parameter's name (its row in the list is `tr[data-id]`)
 * @param from the value on the vehicle now
 * @param to the value to write
 */
export async function queueValue(app: E2eApp, id: string, from: number, to: number): Promise<void> {
  await showParameter(app, id)
  await app.click(`tr[data-id="${id}"]`)
  await app.fill('#draft', String(to))
  await app.waitFor(`[...document.querySelectorAll('#staged .staged-row')].some(r => r.dataset.id === ${JSON.stringify(id)}
    && r.textContent.replace(/\\s+/gu, ' ').includes('${from} → ${to}'))`)
}

/**
 * What the button that writes the changes looks like, for a press that did not open the question (issue #343, a click that
 * did nothing): whether it is enabled, what it says, where it is, and what is at the middle of it.
 *
 * @param app the running app
 * @returns a line of text for the failure message
 */
async function describeWriteButton(app: E2eApp): Promise<string> {
  try {
    return await app.evaluate<string>(`JSON.stringify((() => {
      const button = document.querySelector('#write-staged')
      const box = button?.getBoundingClientRect()
      const over = box && document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2)

      return {
        disabled: button?.disabled,
        text: button?.textContent.trim(),
        box: box && [box.left, box.top, box.width, box.height].map(Math.round),
        over: over && [over.tagName, over.id, over.className.toString()],
        dialog: document.querySelectorAll('dialog[open]').length,
        question: document.querySelector('#question')?.textContent,
        staged: document.querySelector('#staged')?.innerText,
        connection: document.querySelector('#connection')?.innerText,
        hash: location.hash,
      }
    })())`)
  } catch (error) {
    return `(the page could not be read: ${String(error)})`
  }
}

/** A page expression: true when what is at the middle of the Write button is the button itself, not something over it. */
const WRITE_BUTTON_UNCOVERED = `(() => {
  const button = document.querySelector('#write-staged')
  const box = button?.getBoundingClientRect()

  return Boolean(box) && button.contains(document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2))
})()`

/**
 * Presses "Write N and verify" until the question is asked: a click through DevTools can occasionally land and do nothing (as
 * the others here), so a press that did not open it is made again. The last one fails with what the button looked like.
 *
 * Nothing may cover the button when it is pressed. (The toasts used to be in the bottom right corner, over the button, and a
 * press went to a toast; they are at the bottom left now. The check stays: it costs nothing when the button is free.)
 *
 * @param app the running app
 * @param question the question that is expected
 * @param left how many presses remain
 */
async function pressUntilAsked(app: E2eApp, question: string | RegExp, left: number): Promise<void> {
  await app.waitFor(WRITE_BUTTON_UNCOVERED, 30_000)
  await app.click('#write-staged')

  try {
    await app.waitForText('#question', question, left === 1 ? 10_000 : NOTICED_WITHIN_MS)
  } catch (error) {
    if (left === 1) {
      throw new Error(`${String(error)}\n${await describeWriteButton(app)}`, { cause: error })
    }
    await pressUntilAsked(app, question, left - 1)
  }
}

/**
 * Makes a text into a regular expression's source that matches exactly that text.
 *
 * @param text the text
 * @returns the source
 */
function literal(text: string): string {
  return text.replaceAll(/[.*+?^${}()|[\]\\]/gu, '\\$&')
}

/**
 * What the question of a write may be: the sentence, then none of the two lines about the vehicle's state, or one of them (a
 * vehicle that is armed, or whose state is not known: the simulated one in the window has sent no telemetry), then the rest. Any
 * other line there is a wrong question.
 *
 * @param sentence the first line ("Write 1 parameter to the vehicle?")
 * @param rest the source of a regular expression for what follows (the lines of the changes), or for what it begins with
 * @param whole whether `rest` is all that follows (the pattern is anchored at the end too)
 * @returns the pattern
 */
export function questionPattern(sentence: string, rest: string, whole = false): RegExp {
  const state = `(?:${literal(ARMED_LINE)}\\n|${literal(UNKNOWN_LINE)}\\n)?`

  return new RegExp(`^${literal(sentence)}\\n${state}${rest}${whole ? '$' : ''}`, 'u')
}

/**
 * Asks for the queued changes to be written: presses "Write N and verify", and waits for the one question, which has a line
 * for every change with the value it has and the value it is given. It is not answered here (a test that checks the dialog
 * does that itself; `confirmWrite` says yes).
 *
 * @param app the running app
 * @param changes the changes that are queued, in order
 */
export async function askToWriteQueued(app: E2eApp, changes: { id: string, from: number, to: number }[]): Promise<void> {
  const noun = changes.length === 1 ? 'parameter' : 'parameters'
  const lines = changes.map(change => `${change.id} ${change.from} → ${change.to}`)
  const sentence = `Write ${changes.length} ${noun} to the vehicle?`
  await pressUntilAsked(app, questionPattern(sentence, literal(lines.join('\n')), true), 2)
}

/**
 * Waits until a queued change was written and the vehicle read it back: the value in the list is the one written (the list
 * takes the vehicle's read-back, not what was asked), the change has left the list of changes (a change the vehicle read back is
 * done), and no alert is raised. The alert region is always in the page, so a missing one is a failure and not an empty text.
 * The search is taken away at the end, so that the line under the list counts the whole list again.
 *
 * @param app the running app
 * @param id the parameter's name (its row in the list is `tr[data-id]`)
 * @param value the value that was written
 * @param timeoutMs how long the vehicle may take
 */
export async function waitForQueuedWritten(app: E2eApp, id: string, value: number, timeoutMs = 10_000): Promise<void> {
  await showParameter(app, id)
  await app.waitForText(`tr[data-id="${id}"] td.num`, new RegExp(`^${value}$`, 'u'), timeoutMs)
  const queued = `[...document.querySelectorAll('#staged .staged-row')].some(r => r.dataset.id === ${JSON.stringify(id)})`
  await app.waitFor(`!${queued}`, timeoutMs)
  // What the user is told: a toast says that the change was written and read back.
  await app.waitFor(`document.querySelector('.kit-toast.sev-success')?.textContent.includes('written and read back')`, timeoutMs)
  const alert = `document.querySelector('#staged .staged-status[role="alert"]')`
  await app.waitFor(`${alert} !== null`)
  const said = await app.evaluate<string>(`${alert}.textContent.trim()`)
  if (said !== '') {
    throw new Error(`the list shows ${value}, but the changes say: ${said}`)
  }
  await showAllParameters(app)
}

/**
 * Answers the open confirmation no.
 *
 * @param app the running app
 */
export async function cancelConfirm(app: E2eApp): Promise<void> {
  await app.waitFor('document.querySelector(\'#confirm-cancel\') !== null')
  await sleep(CONFIRMATION_ARMS_MS)
  await app.click('#confirm-cancel')
  await app.waitFor('document.querySelector(\'#confirm\') === null')
}

/**
 * Clicks Connect until the page reacts. Right after the window opens, a click can land before the
 * page is laid out and do nothing. It only clicks again if nothing changed, so a click that did
 * work is never repeated.
 *
 * @param app the running app
 * @throws {Error} if no click had any effect
 */
export async function clickConnect(app: E2eApp): Promise<void> {
  const before = await app.text('#connection')
  const changed = `document.querySelector('#connection').innerText.trim() !== ${JSON.stringify(before.trim())}`
  if (!await clickUntilNoticed(app, changed, ATTEMPTS)) {
    throw new Error(`${ATTEMPTS} clicks on Connect did nothing: #connection still says ${JSON.stringify(before)}`)
  }
}
