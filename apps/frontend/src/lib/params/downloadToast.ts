// The toast of a parameter download: one that stays while the download runs (a bar, and under it the way the parameters come,
// by FTP or one by one, and the count; closing it cancels the download), and that becomes the word of how it ended and goes
// after the usual time. A screen reader is told when it starts and how it ends (its text changes only then, and is shown only
// then); the bar and its line are for the eye (ToastHost.vue hides them from the ear).
import type { ParamsProgress } from '@/generated/app'
import { type Toasts } from '@/composables/toasts'
import { say } from '@/i18n/say'

/** The toast of one download. */
export interface DownloadToast {
  /** How far the download is. */
  progress: (progress: ParamsProgress) => void
  /** The download is over, with `count` parameters and `missing` that never arrived. */
  done: (count: number, missing: number) => void
  /** The download was cancelled (by the user: from the toast, or another way). */
  cancelled: () => void
  /** The download failed. */
  failed: () => void
}

/** Which toast is the next one: each download has its own, so that two close together are not counted as one. */
let downloads = 0

/** The toast of a download that is under way. */
class RunningToast implements DownloadToast {
  private open = true
  private readonly key: number

  /**
   * Shows the toast.
   *
   * @param toasts the queue
   * @param onClose called when the user closes the toast while the download runs: the download is to be cancelled
   */
  constructor(private readonly toasts: Toasts, onClose: () => void) {
    downloads += 1
    this.key = toasts.push({
      id: `params.download.${downloads}`,
      severity: 'info',
      text: say('params.progress.running'),
      sticky: true,
      progress: { value: 0, max: 0, label: say('params.progress.starting') },
      dismissLabel: say('params.progress.cancelDownload'),
      onDismiss: reason => {
        this.open = false

        if (reason === 'manual') {
          onClose()
        }
      },
    })
  }

  progress(p: ParamsProgress): void {
    const method = say(`params.progress.method.${p.source}`)
    const label = say('params.progress.label', { received: p.received, total: p.total, method })
    this.toasts.update(this.key, { progress: { value: p.received, max: p.total, label } })
  }

  done(count: number, missing: number): void {
    // A list that is not whole is not good news: a warning, with how many are missing. A whole one is a passing word: the same
    // toast says it for a moment (it is not a success toast, and holds no other back) and goes, which is no cancel. To the ear
    // the shell's status says it (ConnectionAnnouncement), so the toast is for the eye only.
    if (missing > 0) {
      this.end('warning', say('params.progress.incomplete', { count, missing }))
    } else {
      this.end('info', say('params.progress.done', { count }, count), true)
    }
  }

  cancelled(): void {
    // Closed by the user already: the toast is gone, so what happened is told in a new one.
    if (this.open) {
      this.end('success', say('params.progress.cancelled'))
    } else {
      this.toasts.push({ severity: 'success', text: say('params.progress.cancelled') })
    }
  }

  failed(): void {
    this.end('error', say('params.progress.failed'))
  }

  /**
   * Turns the toast into the word of how the download ended, which goes after the usual time.
   *
   * @param severity how it is told
   * @param text what it says
   * @param brief whether it is a passing word (it goes soon, and holds no other toast back)
   */
  private end(severity: 'info' | 'success' | 'warning' | 'error', text: string, brief = false): void {
    if (this.open) {
      this.open = false
      // Closing it is a dismissal again, and the button has its usual name.
      this.toasts.update(this.key, { severity, text, brief, progress: null, sticky: false, onDismiss: null, dismissLabel: null })
    }
  }
}

/**
 * Shows the toast of a download that has just started.
 *
 * @param toasts the queue
 * @param onClose called when the user closes the toast while the download runs: the download is to be cancelled
 * @returns what to tell the toast as the download goes
 */
export function startDownloadToast(toasts: Toasts, onClose: () => void): DownloadToast {
  return new RunningToast(toasts, onClose)
}
