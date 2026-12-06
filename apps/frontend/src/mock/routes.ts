// How the mock answers a call: each service of the mock says which methods are its own (`routes()`), and the mock backend
// merges them, so that a service is added in one place (its own file) and the backend's switch keeps only what is its own.
import type { Envelope } from '@pikoc-desktop/protocol'

/** Sends the answer of a call. */
export type Reply = (p: Envelope['p']) => void

/** Sends the error of a call. */
export type Fail = (code: string, message: string) => void

/** Answers one call. */
export type Route = (e: Envelope, ok: Reply, fail: Fail) => void

/** The methods a service answers, by name. */
export type Routes = Record<string, Route>
