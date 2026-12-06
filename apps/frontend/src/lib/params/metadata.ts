// Optional parameter metadata: descriptions, units, ranges, named values and bits, loaded from a file. Nothing is invented:
// without metadata a parameter is only its wire type, and edits are checked against that type alone. With metadata, edits
// are also checked against its range and values.
//
// Three kinds of file are read:
//
// 1. Our own format (JSON, version 1; every field of a parameter is optional):
//   { "format": "drone-configurator/param-metadata", "version": 1,
//     "params": { "RTL_ALT": { "description": "…", "longDescription": "…", "units": "cm", "min": 200, "max": 300000,
//                              "increment": 1, "rebootRequired": false },
//                 "FENCE_ENABLE": { "values": { "0": "Disabled", "1": "Enabled" } },
//                 "ARMING_CHECK": { "bits": { "0": "All", "1": "Barometer" } } } }
//
// 2. ArduPilot's own definitions, `apm.pdef.json` (what Tools/autotest/param_metadata/jsonemit.py writes, and what the
//    ArduPilot site serves per vehicle): { "json": { "version": 0 }, "<group>": { "<NAME>": { "displayName": "…",
//    "description": "…", "Range": { "low": "0", "high": "10" }, "Units": "cm", "Increment": "1", "Values": { "0": "…" },
//    "Bitmask": { "0": "…" }, "RebootRequired": "True", … } } }. Only what is used is kept (the whole file is several
//    megabytes). The display name is the short description, ArduPilot's description is the long one; when a name is in more
//    than one group the first is kept.
//
// 3. ArduPilot's definitions of a released version, `apm.pdef.xml` (metadataXml.ts): what the download of the vehicle's metadata
//    gives (the backend's `metadata.fetch`), as the server has no JSON of a released version.

import { say } from '@/i18n/say'
import { isPdefXml, parsePdefXml } from './metadataXml'

export const METADATA_FORMAT = 'drone-configurator/param-metadata'

export interface ParamMeta {
  /** What the parameter is, in a few words. */
  description?: string
  /** The full explanation. */
  longDescription?: string
  units?: string
  min?: number
  max?: number
  /** The step a value moves by. */
  increment?: number
  /** Allowed values and their names. */
  values?: Record<string, string>
  /** The bits of a bitmask and their names, by bit number. */
  bits?: Record<string, string>
  /** Whether a new value only takes effect after the vehicle is restarted. */
  rebootRequired?: boolean
  /** The vehicle sets it itself (a counter, a device id): nobody is to write it (ArduPilot's `ReadOnly`). */
  readOnly?: boolean
  /** It changes on its own while the vehicle runs (ArduPilot's `Volatile`). */
  volatile?: boolean
  /** Who it is for: `standard` is what everybody sets, `advanced` is what only an expert touches (ArduPilot's `User`). */
  user?: 'standard' | 'advanced'
  /**
   * The group ArduPilot's definitions have it in: the library (`BATT_`, `INS_HNTCH_`, `SERIAL`) or the vehicle's own parameters
   * (`ArduCopter`), as the file writes it. Our own format may give one too.
   */
  group?: string
}

export type Metadata = Map<string, ParamMeta>

type Raw = Record<string, unknown>

/**
 * A plain object.
 *
 * @param value anything
 * @returns it as an object, or undefined for anything else (arrays and null included)
 */
function objectOf(value: unknown): Raw | undefined {
  return typeof value === 'object' && value !== null && !Array.isArray(value) ? value as Raw : undefined
}

/**
 * A text.
 *
 * @param value anything
 * @returns it when it is a non-empty string
 */
function textOf(value: unknown): string | undefined {
  return typeof value === 'string' && value !== '' ? value : undefined
}

/**
 * A number, written as a number or as text (ArduPilot writes them as text).
 *
 * @param value anything
 * @returns the number, or undefined when it is not a finite one
 */
export function numberOf(value: unknown): number | undefined {
  const number = typeof value === 'string' && value.trim() !== '' ? Number(value) : value

  return typeof number === 'number' && Number.isFinite(number) ? number : undefined
}

/**
 * Names by code (values, bits).
 *
 * @param value anything
 * @returns the entries whose name is a text, or undefined when there are none
 */
function namesOf(value: unknown): Record<string, string> | undefined {
  const entries = Object.entries(objectOf(value) ?? {}).filter(([, name]) => typeof name === 'string')

  return entries.length > 0 ? Object.fromEntries(entries) as Record<string, string> : undefined
}

/**
 * Who a parameter is for.
 *
 * @param value anything (ArduPilot writes "Standard" or "Advanced")
 * @returns `standard` or `advanced`, whatever the case, and undefined for anything else
 */
export function userOf(value: unknown): ParamMeta['user'] {
  const text = typeof value === 'string' ? value.trim().toLowerCase() : ''

  return text === 'standard' || text === 'advanced' ? text : undefined
}

/**
 * What of a parameter is known, without the fields that are not.
 *
 * @param meta the fields, some of them undefined
 * @returns the fields that have a value
 */
export function compact(meta: ParamMeta): ParamMeta {
  return Object.fromEntries(Object.entries(meta).filter(([, value]) => value !== undefined)) as ParamMeta
}

/**
 * One parameter of our own format.
 *
 * @param raw what the file has
 * @returns what is known of it
 */
function ownParam(raw: Raw): ParamMeta {
  return compact({
    description: textOf(raw.description),
    longDescription: textOf(raw.longDescription),
    units: textOf(raw.units),
    min: numberOf(raw.min),
    max: numberOf(raw.max),
    increment: numberOf(raw.increment),
    values: namesOf(raw.values),
    bits: namesOf(raw.bits),
    rebootRequired: typeof raw.rebootRequired === 'boolean' ? raw.rebootRequired : undefined,
    readOnly: typeof raw.readOnly === 'boolean' ? raw.readOnly : undefined,
    volatile: typeof raw.volatile === 'boolean' ? raw.volatile : undefined,
    user: userOf(raw.user),
    group: textOf(raw.group),
  })
}

/**
 * One parameter of an ArduPilot definition file.
 *
 * @param raw what the file has
 * @returns what is known of it
 */
function ardupilotParam(raw: Raw): ParamMeta {
  // The keys are in the case the generator wrote them (jsonemit.py dumps each parameter's own attributes: `DisplayName`,
  // `Description`, `Range`, `Units`, ...; the lower-case `displayName` and `description` it builds are never used), so they
  // are read without regard to case.
  const field = lowerKeys(raw)
  const range = objectOf(field.range)
  const name = textOf(field.displayname)
  const text = textOf(field.description)

  return compact({
    description: name ?? text,
    longDescription: name ? text : undefined,
    units: textOf(field.units),
    min: numberOf(range?.low),
    max: numberOf(range?.high),
    increment: numberOf(field.increment),
    values: namesOf(field.values),
    bits: namesOf(field.bitmask),
    rebootRequired: flagOf(field.rebootrequired),
    readOnly: flagOf(field.readonly),
    volatile: flagOf(field.volatile),
    user: userOf(field.user),
  })
}

/**
 * A flag of an ArduPilot definition: written as the text "True" (or "False"), around which a file may have spaces.
 *
 * @param value what the file has
 * @returns whether it is set, or undefined when the file does not say
 */
export function flagOf(value: unknown): boolean | undefined {
  if (value === undefined) {
    return undefined
  }

  return value === true || (typeof value === 'string' && value.trim() === 'True')
}

/**
 * An object with its keys in lower case.
 *
 * @param raw the object
 * @returns the same members by lower-case key
 */
function lowerKeys(raw: Raw): Raw {
  return Object.fromEntries(Object.entries(raw).map(([key, value]) => [key.toLowerCase(), value]))
}

/**
 * The parameters of our own format.
 *
 * @param params the file's `params`
 * @returns the metadata by parameter name
 */
function fromOwn(params: Raw): Metadata {
  const out: Metadata = new Map()
  for (const [id, raw] of Object.entries(params)) {
    out.set(id, ownParam(objectOf(raw) ?? {}))
  }

  return out
}

/**
 * A parameter with the group the file has it in.
 *
 * @param meta what is known of it
 * @param group the group's name, as the file writes it (none when it is empty)
 * @returns the same, with the group
 */
export function withGroup(meta: ParamMeta, group: string | null | undefined): ParamMeta {
  return group ? { ...meta, group } : meta
}

/**
 * The parameters of an ArduPilot definition file: one object of parameters for each vehicle and library.
 *
 * @param file the whole file
 * @returns the metadata by parameter name (the first group that has a name keeps it)
 */
function fromArduPilot(file: Raw): Metadata {
  const out: Metadata = new Map()
  for (const [group, params] of Object.entries(file)) {
    for (const [id, raw] of group === 'json' ? [] : Object.entries(objectOf(params) ?? {})) {
      const param = objectOf(raw)
      if (param && !out.has(id)) {
        out.set(id, withGroup(ardupilotParam(param), group))
      }
    }
  }

  return out
}

/** The most characters of a value a file gave that are put in a message. */
const SHOWN_CHARS = 40

/**
 * A value a file gave, as it may be put in a message: control characters are left out and it is cut at 40 characters.
 *
 * @param value what the file holds
 * @returns text that is safe to show
 */
function shown(value: unknown): string {
  const text = String(value).replace(/\p{Cc}/gu, ' ')

  return text.length > SHOWN_CHARS ? `${text.slice(0, SHOWN_CHARS)}…` : text
}

/**
 * Metadata that has something in it.
 *
 * @param metadata what a file gave
 * @returns it, or why there is nothing to load (so that an empty file does not replace what is loaded)
 */
function nonEmpty(metadata: Metadata): Metadata | string {
  return metadata.size > 0 ? metadata : say('reason.noParameters')
}

/**
 * Reads a metadata file.
 *
 * @param text the file's text
 * @returns the metadata by parameter name, or why it isn't metadata
 */
export function parseMetadata(text: string): Metadata | string {
  if (isPdefXml(text)) {
    return nonEmpty(parsePdefXml(text))
  }
  let data: unknown
  try {
    data = JSON.parse(text)
  } catch {
    return say(text.trimStart().startsWith('<') ? 'reason.xml' : 'reason.notJson')
  }
  const d = objectOf(data)
  // ArduPilot's own file starts with `"json": { "version": … }` (the real one has a number, a copy may not).
  if (d && objectOf(d.json) !== undefined && d.format === undefined) {
    return nonEmpty(fromArduPilot(d))
  }
  if (d?.format !== METADATA_FORMAT) {
    return say('reason.notMetadata')
  }
  if (d.version !== 1) {
    return say('reason.metadataVersion', { version: shown(d.version) })
  }
  const params = objectOf(d.params)

  return params ? nonEmpty(fromOwn(params)) : say('reason.noParams')
}

/**
 * Why `value` is not what `meta` says is usual (its range or its values), or null. This is a warning, not a refusal: the
 * ranges and the values of a definition file are advisory (a vehicle can take more than an older file lists), the vehicle
 * validates, and the read-back says what it kept.
 *
 * @param meta what's known about the parameter
 * @param value the new value
 * @returns the warning, or null
 */
export function checkMeta(meta: ParamMeta | undefined, value: number): string | null {
  if (!meta) {
    return null
  }
  if (meta.values && Object.keys(meta.values).length > 0 && !(String(value) in meta.values)) {
    const allowed = Object.entries(meta.values).map(([v, name]) => `${v} (${name})`).join(', ')

    return say('warn.values', { allowed })
  }
  const { min, max } = meta
  if ((min !== undefined && value < min) || (max !== undefined && value > max)) {
    return say('warn.range', { min: min ?? '…', max: max ?? '…', units: meta.units ? ` ${meta.units}` : '' })
  }

  return null
}
