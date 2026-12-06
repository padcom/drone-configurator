// The logs on this computer, as the mock has them (the contract's `logs.local.*`): a list of copies, a read that tells how far it
// is and can be cancelled, the changes of flight mode, series thinned for a chart, and a review of a verified log. The numbers
// are made up for the mock (a smooth flight of two minutes with one vibration peak and a gap in the altitude), the rules are the
// backend's: a log is reviewed only when it is verified, a series is asked of a log that was read, a part of the time with no
// sample is left out, and a field the log lacks is not found.
import type { Envelope } from '@pikoc-desktop/protocol'
import type {
  LocalLog, LocalLogSummary, LogsImported, LogsLocalSeries, LogsLocalSpectrumAsk, ModeChange, ReviewFinding, SeriesAsk,
  SeriesPoint, SeriesResult, TlogReport,
} from '@/generated/app'
import { type ExportAsk, MOCK_MESSAGES, MockSaved, atAnswer } from './mock-local-browser'
import { batchesOf, spectrumOf } from './mock-local-spectrum'
import { type Routes, type Reply, type Fail } from './routes'
import { refusalOfTrack, trackOf } from './mock-local-track'

/** The first and last times of the mock flights (microseconds): two minutes. */
const FIRST_US = 1_000_000
const LAST_US = 121_000_000

/** A copy in the mock's folder, and what its read finds. */
interface MockCopy {
  log: LocalLog
  summary: LocalLogSummary
  modes: ModeChange[]
  review: ReviewFinding[]
  /** Whether it has been read since the mock started. */
  read: boolean
}

const MODES: ModeChange[] = [
  { timeUs: 1_000_000, mode: 0 },
  { timeUs: 11_000_000, mode: 4 },
  { timeUs: 71_000_000, mode: 5 },
  { timeUs: 111_000_000, mode: 9 },
]

const FIRMWARE = 'ArduCopter V4.7.2 (fb773567)'

/**
 * The review of the mock flights.
 *
 * @param peak the vibration peak (m/s/s)
 * @returns the findings
 */
function reviewOf(peak: number): ReviewFinding[] {
  const level = peak > 30 ? 'warn' : 'ok'

  return [
    { id: 'vibration.x', level, value: peak, limit: 30, atUs: 48_000_000, samples: 1200 },
    { id: 'vibration.y', level: 'ok', value: 12, limit: 30, atUs: 20_000_000, samples: 1200 },
    { id: 'vibration.z', level: 'ok', value: 9, limit: 30, atUs: 20_000_000, samples: 1200 },
    { id: 'vibration.clipping', level: 'ok', value: 0, limit: 0 },
    { id: 'gps.satellites', level: 'ok', value: 13, limit: 12, atUs: 30_000_000, samples: 400 },
    { id: 'gps.hdop', level: 'ok', value: 0.9, limit: 1.5, atUs: 30_000_000, samples: 400 },
    { id: 'gps.fix', level: 'ok', value: 0, limit: 0, samples: 400 },
    { id: 'ekf.variance', level: 'ok', value: 0.3, limit: 0.8, atUs: 50_000_000, samples: 800 },
    { id: 'errors.logged', level: 'ok', value: 0, limit: 0 },
    { id: 'battery.voltage', level: 'info', value: 14.9, limit: 0, atUs: 119_000_000, samples: 400 },
    { id: 'battery.current', level: 'info', value: 21, limit: 0, atUs: 12_000_000, samples: 400 },
  ]
}

/** What the reader found in the mock's recording: it ends in the middle of a record (normal for a recording that was cut). */
const TLOG_REPORT: TlogReport = {
  records: 5230,
  v1: 0,
  v2: 5230,
  signed: 0,
  crcFailures: 0,
  unknown: 3,
  jitter: 12,
  segments: 1,
  bytesSkipped: 0,
  bytesCut: 17,
  cutEnd: true,
  dated: true,
  firstUs: 0,
  lastUs: LAST_US - FIRST_US,
  vehicles: 2,
  sysid: 1,
  compid: 1,
}

/** The findings a recording cannot support: no data, never a pass. */
const NO_DATA_IN_A_TLOG = ['ekf.variance', 'errors.logged']

/** The name the mock's recording had, and its key in the library. */
const TLOG_NAME = 'flight.tlog'
const TLOG_KEY = 'imported/00000000-5eed5eed.tlog'

/**
 * The recording the mock imports: verified (the copy has the CRC taken at import), with the reader's report and its review.
 *
 * @returns the copy
 */
function importedCopy(): MockCopy {
  return {
    log: {
      vehicle: 'imported', crc: '5eed5eed', key: TLOG_KEY, id: 0, size: 1_480_000, modified: 1_783_400_000_000, source: 'tlog',
    },
    summary: {
      verified: true,
      messages: TLOG_REPORT.records,
      problems: 3,
      firstUs: 0,
      lastUs: LAST_US - FIRST_US,
      firmware: 'ArduCopter (from the vehicle type in its heartbeat)',
      modeChanges: MODES.length,
      cutEnd: true,
      report: TLOG_REPORT,
    },
    modes: MODES.map(m => ({ ...m, timeUs: Number(m.timeUs) - FIRST_US })),
    // A recording cannot say these: no data, never a pass.
    review: reviewOf(16).map(f => (NO_DATA_IN_A_TLOG.includes(f.id) ? { id: f.id, level: 'no-data' as const } : f)),
    read: false,
  }
}

/** What a mock flight is like. */
interface Flight {
  id: number
  modified: number
  verified: boolean
  peak: number
  times: boolean
}

/**
 * A copy of the mock.
 *
 * @param f what it is like
 * @returns the copy
 */
function copyOf(f: Flight): MockCopy {
  return {
    log: {
      vehicle: 'uid-mock',
      crc: '1a2b3c4d',
      key: `uid-mock/0000000${f.id}-1a2b3c4d.BIN`,
      id: f.id,
      size: 6_200_000 + f.id,
      modified: f.modified,
      source: 'dataflash',
    },
    summary: {
      verified: f.verified,
      messages: 152_000,
      problems: 0,
      ...f.times ? { firstUs: FIRST_US, lastUs: LAST_US, firmware: FIRMWARE } : {},
      modeChanges: f.times ? MODES.length : 0,
    },
    modes: f.times ? MODES : [],
    review: reviewOf(f.peak),
    read: false,
  }
}

/**
 * The copies the mock has: a verified flight with a vibration peak, a verified one that is clean, a copy whose bytes are not
 * the CRC in its name (read, not reviewed), and a log with no times in it.
 *
 * @returns the copies
 */
function initial(): MockCopy[] {
  return [
    copyOf({ id: 3, modified: 1_783_300_000_000, verified: true, peak: 41, times: true }),
    copyOf({ id: 2, modified: 1_783_200_000_000, verified: false, peak: 16, times: true }),
    copyOf({ id: 1, modified: 1_783_100_000_000, verified: true, peak: 16, times: true }),
    copyOf({ id: 4, modified: 1_783_000_000_000, verified: true, peak: 0, times: false }),
  ]
}

/** A mock signal: its value at a time (seconds from the start of the log), or null where the mock has none. */
type Signal = (seconds: number) => number | null

/**
 * The rate the mock flight asks for on an axis: it steps from level to level at the times given (seconds from the log's start).
 *
 * @param steps the times and the levels they go to
 * @returns the signal of the desired rate
 */
function desiredRate(steps: readonly [number, number][]): Signal {
  return s => steps.filter(([at]) => at <= s).at(-1)?.[1] ?? 0
}

/**
 * The level a step goes to.
 *
 * @param steps the times and the levels
 * @param index which step (there is none before the first: level 0)
 * @returns the level
 */
function levelOf(steps: readonly [number, number][], index: number): number {
  return steps[index]?.[1] ?? 0
}

/**
 * The rate the mock flight has on an axis: a lag of 100 ms behind the desired rate (a first-order response: no overshoot).
 *
 * @param steps the times and the levels the desired rate goes to
 * @returns the signal of the actual rate
 */
function actualRate(steps: readonly [number, number][]): Signal {
  return s => {
    const index = steps.findLastIndex(([at]) => at <= s)
    const from = levelOf(steps, index - 1)

    return index < 0 ? 0 : from + (levelOf(steps, index) - from) * (1 - Math.exp(-(s - (steps[index]?.[0] ?? 0)) / 0.1))
  }
}

/** The steps of the mock flight on roll (three, the first the largest) and on pitch (two); yaw has none. */
const ROLL_STEPS: readonly [number, number][] = [[20, 57], [55, 10], [90, -30]]
const PITCH_STEPS: readonly [number, number][] = [[30, 30], [70, 0]]

/** The signals of the mock flight, by `message.field`: what the mock flight has and the log of another vehicle may not. */
const SIGNALS: Readonly<Record<string, Signal>> = {
  'RATE.RDes': desiredRate(ROLL_STEPS),
  'RATE.R': actualRate(ROLL_STEPS),
  'RATE.PDes': desiredRate(PITCH_STEPS),
  'RATE.P': actualRate(PITCH_STEPS),
  'RATE.YDes': desiredRate([]),
  'RATE.Y': actualRate([]),
  'ATT.Roll': s => 10 * Math.sin(s / 6),
  'ATT.Pitch': s => 6 * Math.cos(s / 9),
  // The altitude has a gap from 70 s to 75 s.
  'CTUN.Alt': s => (s >= 70 && s < 75 ? null : Math.min(30, s * 2, 120 - s)),
  'VIBE.VibeX': s => 8 + 4 * Math.sin(s / 3 + 1),
  'VIBE.VibeY': s => 8 + 4 * Math.sin(s / 3 + 2),
  'VIBE.VibeZ': s => 8 + 4 * Math.sin(s / 3 + 3),
  'BAT.Volt': s => 16.8 - s * 0.02,
}

/** The units the mock flight's log names, by message (as a real log's FMTU and UNIT do). */
const UNITS: Readonly<Record<string, string>> = { ATT: 'deg', CTUN: 'm', BAT: 'V', VIBE: 'm/s/s', RATE: 'deg/s' }

/** The mock flight's one vibration peak: 41 m/s/s on X, one sample, at 47 s from the start of the log. */
const PEAK_S = 47

/** The times the mock cuts: first and last (microseconds), the number of parts; `known` is false for a log with no times. */
interface Range {
  from: number
  to: number
  buckets: number
  known: boolean
  /** The first time of the log (microseconds): the signals count from it. */
  origin: number
}

/**
 * Whether a part of the time has the mock flight's one vibration peak in it.
 *
 * @param key which series it is
 * @param seconds where the part begins
 * @param length how long the part is (seconds)
 * @returns true for the part with the peak
 */
function holdsPeak(key: string, seconds: number, length: number): boolean {
  return key === 'VIBE.VibeX' && seconds <= PEAK_S && PEAK_S < seconds + length
}

/**
 * One part of the time of a series: its smallest and largest value, or nothing where the signal has none.
 *
 * @param signal the signal
 * @param key which series it is
 * @param range the times
 * @param index the part
 * @returns the point, or null
 */
function pointAt(signal: Signal, key: string, range: Range, index: number): SeriesPoint | null {
  const part = (range.to - range.from + 1) / range.buckets
  const seconds = (range.from - range.origin + index * part) / 1e6
  const a = signal(seconds)
  const b = signal(seconds + part / 2e6)
  if (a === null || b === null) {
    return null
  }

  // The peak is one sample: the part that has it keeps it as its largest value.
  return { index, min: Math.min(a, b), max: holdsPeak(key, seconds, part / 1e6) ? 41 : Math.max(a, b), count: 10 }
}

/**
 * The points of a series: the parts of the time that the signal has a value for.
 *
 * @param signal the signal
 * @param key which series it is
 * @param range the times
 * @returns the points
 */
function pointsOf(signal: Signal, key: string, range: Range): SeriesPoint[] {
  const all = Array.from({ length: range.buckets }, (_, index) => pointAt(signal, key, range, index))

  return all.filter((point): point is SeriesPoint => point !== null)
}

/**
 * The unit of a series that was found, if the mock log names one.
 *
 * @param found whether the series is in the log
 * @param message the message
 * @returns `{ unit }`, or nothing
 */
function unitOf(found: boolean, message: string): { unit?: string } {
  const unit = UNITS[message]

  return found && unit !== undefined ? { unit } : {}
}

/**
 * One series of the answer.
 *
 * @param ask what is asked
 * @param range the times
 * @returns the result
 */
function resultOf(ask: SeriesAsk, range: Range): SeriesResult {
  const key = `${ask.message}.${ask.field}`
  const signal = SIGNALS[key]
  const found = range.known && signal !== undefined

  return {
    message: ask.message,
    field: ask.field,
    found,
    ...unitOf(found, ask.message),
    points: found ? pointsOf(signal, key, range) : [],
    invalid: 0,
  }
}

/** The part of the time a series is asked for, when it is not the whole log. */
interface Cut {
  /** Where it begins (microseconds of the log). */
  fromUs?: number
  /** Where it ends. */
  toUs?: number
}

/**
 * A time that may have been asked for.
 *
 * @param asked the time asked for, if any
 * @param whole the time of the whole log
 * @returns the time asked for, else the whole
 */
function timeOf(asked: number | undefined, whole: number): number {
  return asked === undefined ? whole : Number(asked)
}

/**
 * The times of a log that was read, cut in parts; `known` is false for a log with no times.
 *
 * @param summary what the read found
 * @param buckets how many parts
 * @param cut the part of the time asked for
 * @returns the range
 */
function rangeOf(summary: LocalLogSummary, buckets: number, cut: Cut): Range {
  if (summary.firstUs === undefined) {
    return { from: 0, to: 0, buckets, known: false, origin: 0 }
  }
  const first = Number(summary.firstUs)
  const last = Number(summary.lastUs ?? first)

  return { from: timeOf(cut.fromUs, first), to: timeOf(cut.toUs, last), buckets, known: true, origin: first }
}

/** The logs on this computer, as the mock has them. */
export class MockLocalLogs {
  copies = initial()
  /** The files the exports wrote. */
  readonly saved = new MockSaved()
  /** The read that is under way, to stop it. */
  reading: { timer: ReturnType<typeof setInterval>, fail: Fail, key?: string } | undefined

  /**
   * Makes the library.
   *
   * @param send sends an event to the interface
   * @param stepMs how long a step of a read takes
   */
  constructor(private readonly send: (e: Omit<Envelope, 'v'>) => void, private readonly stepMs = 5) {}

  /**
   * The copy with a key, or an error to the caller.
   *
   * @param key the key
   * @param fail sends an error
   * @returns the copy, or undefined after it failed
   */
  private find(key: string, fail: Fail): MockCopy | undefined {
    const copy = this.copies.find(c => c.log.key === key)
    if (!copy) {
      fail('NOT_FOUND', 'there is no such log')
    }

    return copy
  }

  /**
   * The copy with a key that was read (else the caller is told it was not).
   *
   * @param key the key
   * @param fail sends an error
   * @returns the copy, or undefined after it failed
   */
  private findRead(key: string, fail: Fail): MockCopy | undefined {
    const copy = this.find(key, fail)
    if (copy && !copy.read) {
      fail('NOT_READ', 'the log has not been read (lately), or it changed since: read it again')

      return undefined
    }

    return copy
  }

  /**
   * Answers with the copies, newest first, with what a read found of those that were read.
   *
   * @param ok sends the answer
   */
  list(ok: Reply): void {
    const logs = this.copies.map(c => (c.read ? { ...c.log, summary: c.summary } : { ...c.log }))
    ok({ logs: logs.sort((a, b) => Number(b.modified) - Number(a.modified)), truncated: false })
  }

  /**
   * Imports a recording: the first time it is a new entry, the same content again is the entry that is there.
   *
   * @param ok sends the answer
   */
  importFile(ok: Reply): void {
    const there = this.copies.find(c => c.log.source === 'tlog')
    const copy = there ?? importedCopy()
    if (!there) {
      this.copies.push(copy)
    }
    const answer: LogsImported = {
      cancelled: false,
      duplicate: there !== undefined,
      key: copy.log.key,
      name: TLOG_NAME,
      crc: copy.log.crc,
      size: copy.log.size,
      report: TLOG_REPORT,
    }
    setTimeout(() => ok(answer), this.stepMs * 2)
  }

  /**
   * Reads a log: three steps of progress, then what is in it.
   *
   * @param key the log
   * @param ok sends the answer
   * @param fail sends an error
   */
  read(key: string, ok: Reply, fail: Fail): void {
    const copy = this.find(key, fail)
    if (!copy) {
      return
    }
    if (this.reading) {
      fail('BUSY', 'a log is being read')

      return
    }
    let step = 0
    const total = Number(copy.log.size)
    const timer = setInterval(() => {
      step += 1
      this.send({ k: 'event', n: 'logs.local.progress', p: { key, bytes: Math.floor(total * step / 3), total } })

      if (step >= 3) {
        clearInterval(timer)
        this.reading = undefined
        copy.read = true
        ok(copy.summary)
      }
    }, this.stepMs)
    this.reading = { timer, fail, key }
  }

  /**
   * Stops the read that is under way: it fails with ABORTED.
   *
   * @param key the log whose read is to stop; undefined for whatever runs
   * @param ok sends the (empty) answer
   */
  cancel(key: string | undefined, ok: Reply): void {
    // With a key, only a read of that log stops (a page stops its own read, never another page's).
    if (this.reading && [undefined, this.reading.key].includes(key)) {
      clearInterval(this.reading.timer)
      this.reading.fail('ABORTED', 'the read was stopped')
      this.reading = undefined
    }
    ok(null)
  }

  /**
   * The changes of mode of a log that was read.
   *
   * @param key the log
   * @param ok sends the answer
   * @param fail sends an error
   */
  modes(key: string, ok: Reply, fail: Fail): void {
    const copy = this.findRead(key, fail)
    if (copy) {
      ok({ modes: copy.modes, cut: false })
    }
  }

  /**
   * The review of a log that was read and is verified.
   *
   * @param key the log
   * @param ok sends the answer
   * @param fail sends an error
   */
  review(key: string, ok: Reply, fail: Fail): void {
    const copy = this.findRead(key, fail)
    if (copy && !copy.summary.verified) {
      fail('NOT_VERIFIED', 'the log is not verified (its CRC is not the one the vehicle gave): no review')
    } else if (copy) {
      ok({ findings: copy.review })
    }
  }

  /**
   * Series thinned for a chart: the time cut in parts, the smallest and largest value of each, a gap where there is no value.
   *
   * @param ask the request
   * @param ask.key the log
   * @param ask.series the series asked for
   * @param ask.buckets how many parts
   * @param ask.fromUs where the part of the time begins, when it is a part
   * @param ask.toUs where it ends
   * @param ok sends the answer
   * @param fail sends an error
   */
  series(ask: Cut & { key: string, series: SeriesAsk[], buckets: number }, ok: Reply, fail: Fail): void {
    const copy = this.findRead(ask.key, fail)
    if (!copy) {
      return
    }
    const range = rangeOf(copy.summary, ask.buckets, ask)
    const answer: LogsLocalSeries = {
      fromUs: range.from,
      toUs: range.to,
      buckets: ask.buckets,
      series: ask.series.map(s => resultOf(s, range)),
    }
    // A pass over the file takes its time (two steps of a read here): the page is in its loading phase meanwhile.
    setTimeout(() => ok(answer), this.stepMs * 2)
  }

  /**
   * The kinds of message of a log that was read.
   *
   * @param key the log
   * @param ok sends the answer
   * @param fail sends an error
   */
  messages(key: string, ok: Reply, fail: Fail): void {
    const copy = this.findRead(key, fail)
    if (copy) {
      // A recording can have more kinds than are listed.
      // (a log with no times in it has no RATE either: nothing of its flight was logged)
      const kinds = copy.summary.firstUs === undefined
        ? { types: MOCK_MESSAGES.types.filter(type => type.name !== 'RATE') }
        : MOCK_MESSAGES
      const answer = copy.log.source === 'tlog' ? { ...MOCK_MESSAGES, more: 3 } : kinds
      setTimeout(() => ok(answer), this.stepMs)
    }
  }

  /**
   * The fields of a kind at a time.
   *
   * @param ask the request
   * @param ask.key the log
   * @param ask.message the kind
   * @param ask.timeUs the time
   * @param ok sends the answer
   * @param fail sends an error
   */
  at(ask: { key: string, message: string, timeUs: number }, ok: Reply, fail: Fail): void {
    if (this.findRead(ask.key, fail)) {
      setTimeout(() => ok(atAnswer(SIGNALS, { message: ask.message, timeUs: Number(ask.timeUs) }, FIRST_US)), this.stepMs)
    }
  }

  /**
   * The raw IMU batches of a log that was read.
   *
   * @param key the log
   * @param ok sends the answer
   * @param fail sends an error
   */
  batches(key: string, ok: Reply, fail: Fail): void {
    if (this.findRead(key, fail)) {
      setTimeout(() => ok(batchesOf(key)), this.stepMs)
    }
  }

  /**
   * The spectrum of one sensor of a log that was read; a sensor with no batch is not an empty spectrum but unavailable.
   *
   * @param ask the request
   * @param ok sends the answer
   * @param fail sends an error
   */
  spectrum(ask: LogsLocalSpectrumAsk, ok: Reply, fail: Fail): void {
    if (!this.findRead(ask.key, fail)) {
      return
    }
    const answer = spectrumOf(ask)
    if (answer === null) {
      fail('UNAVAILABLE', 'the log has no batch of that sensor to make a spectrum of')
    } else {
      setTimeout(() => ok(answer), this.stepMs * 2)
    }
  }

  /**
   * Where a log that was read flew (the replay): the positions, home and the events; a log with no position is unavailable, with
   * the reason (nothing is made up), and a log that is not verified gives nothing.
   *
   * @param key the log
   * @param ok sends the answer
   * @param fail sends an error
   */
  track(key: string, ok: Reply, fail: Fail): void {
    const copy = this.findRead(key, fail)
    if (copy) {
      const refused = refusalOfTrack(copy)
      if (refused) {
        fail(refused[0], refused[1])
      } else {
        setTimeout(() => ok(trackOf(Number(copy.summary.firstUs ?? 0))), this.stepMs * 2)
      }
    }
  }

  /**
   * Writes a log or a kind to a file: the first press never replaces a file, GPX and KML need a track (only log 3 has one).
   *
   * @param ask the request
   * @param ok sends the answer
   * @param fail sends an error
   */
  export(ask: ExportAsk, ok: Reply, fail: Fail): void {
    if (!this.findRead(ask.key, fail)) {
      return
    }
    if (ask.format !== 'csv' && !ask.key.includes('00000003')) {
      fail('UNAVAILABLE', 'the log has no GPS position with a 3D fix, so there is no track to write')
    } else {
      setTimeout(() => ok(this.saved.save(ask)), this.stepMs)
    }
  }

  /**
   * The calls this service answers.
   *
   * @returns them, by method
   */
  routes(): Routes {
    return {
      'logs.local.list': (_e, ok) => this.list(ok),
      'logs.import': (_e, ok) => this.importFile(ok),
      'logs.local.read': (e, ok, fail) => this.read((e.p as { key: string }).key, ok, fail),
      'logs.local.modes': (e, ok, fail) => this.modes((e.p as { key: string }).key, ok, fail),
      'logs.local.review': (e, ok, fail) => this.review((e.p as { key: string }).key, ok, fail),
      'logs.local.series': (e, ok, fail) => this.series(e.p as { key: string, series: SeriesAsk[], buckets: number }, ok, fail),
      'logs.local.track': (e, ok, fail) => this.track((e.p as { key: string }).key, ok, fail),
      'logs.local.messages': (e, ok, fail) => this.messages((e.p as { key: string }).key, ok, fail),
      'logs.local.at': (e, ok, fail) => this.at(e.p as { key: string, message: string, timeUs: number }, ok, fail),
      'logs.local.export': (e, ok, fail) => this.export(e.p as ExportAsk, ok, fail),
      'logs.local.batches': (e, ok, fail) => this.batches((e.p as { key: string }).key, ok, fail),
      'logs.local.spectrum': (e, ok, fail) => this.spectrum(e.p as LogsLocalSpectrumAsk, ok, fail),
      'logs.local.cancel': (e, ok) => this.cancel((e.p as { key?: string } | null)?.key, ok),
    }
  }
}
