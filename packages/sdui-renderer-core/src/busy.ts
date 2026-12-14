// Every platform this runs on has timers, but the language's own types do not list them.
declare function setTimeout(run: () => void, ms: number): number;
declare function clearTimeout(id: number | undefined): void;

/** No skeleton for a reply faster than this, so quick replies do not flash. */
export const SKELETON_DELAY_MS = 150;
/** Once shown, a skeleton stays at least this long, for the same reason. */
export const SKELETON_MINIMUM_MS = 300;

/**
 * Says when to show skeletons in place of data, while calls that will replace it are running.
 * `show` is called with true, then false. `running` is told straight away, with no delay, when the
 * first call starts and when the last one ends, so buttons can stop taking presses meanwhile.
 */
export function createBusy(show: (busy: boolean) => void, running?: (running: boolean) => void) {
  let count = 0;
  let shownAt: number | undefined;
  let timer: number | undefined;

  const later = (ms: number, run: () => void) => {
    clearTimeout(timer);
    timer = setTimeout(run, ms);
  };
  const hide = () => {
    shownAt = undefined;
    show(false);
  };

  function start() {
    count += 1;
    if (count === 1) running?.(true);
    if (shownAt !== undefined) clearTimeout(timer); // already showing: stay
    else if (count === 1) {
      later(SKELETON_DELAY_MS, () => {
        shownAt = Date.now();
        show(true);
      });
    }
  }

  function end() {
    count -= 1;
    if (count > 0) return;
    running?.(false);
    if (shownAt === undefined) return clearTimeout(timer);
    const left = SKELETON_MINIMUM_MS - (Date.now() - shownAt);
    if (left <= 0) hide();
    else later(left, hide);
  }

  return {
    async track<T>(call: Promise<T>): Promise<T> {
      start();
      try {
        return await call;
      } finally {
        end();
      }
    },
  };
}
