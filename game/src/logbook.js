// The ship's log: dated lines in the order they were written, rendered as the last few.
// Times are mission-relative (T+04:17), never wall-clock, so a staged screenshot is reproducible.

/** Seconds since launch, as T+MM:SS. */
export function stamp(seconds) {
  const whole = Math.max(0, Math.floor(seconds));
  const mm = String(Math.floor(whole / 60)).padStart(2, '0');
  const ss = String(whole % 60).padStart(2, '0');
  return `T+${mm}:${ss}`;
}

export function createLog(capacity = 40) {
  const lines = [];
  return {
    push(seconds, text, tone = 'plain') {
      lines.push({ at: stamp(seconds), text, tone });
      if (lines.length > capacity) lines.shift();
    },
    clear() {
      lines.length = 0;
    },
    /** The newest `count` entries, oldest first. */
    tail(count = 8) {
      return lines.slice(-count);
    },
    get size() {
      return lines.length;
    },
  };
}
