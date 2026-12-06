// An answer that comes for something that is no longer current (another vehicle connected, a run was stopped) is dropped: the
// model marks what it asks, and looks whether the mark is still current when the answer comes.

/** The current generation of a model's work: a new one begins when what it was for is gone. */
export class Generation {
  private now = 0

  /** A new generation: what was asked before is stale. */
  next(): void {
    this.now += 1
  }

  /**
   * A mark of the generation now.
   *
   * @returns whether no new generation began since the mark was made
   */
  mark(): () => boolean {
    const at = this.now

    return () => at === this.now
  }
}
