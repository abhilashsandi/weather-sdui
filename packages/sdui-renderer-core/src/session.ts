import { createActionHandlers, type AppActions } from './actions.js';
import { createBusy } from './busy.js';
import { stateUpdates } from './state.js';
import { safeTelemetry, type Telemetry } from './telemetry.js';

// Every platform this runs on has it, but the language's own types do not list it.
declare function structuredClone<T>(value: T): T;

type State = Record<string, unknown>;

/** The part of json-render's state store this needs. Both its web and its native package have it. */
interface Store {
  update(updates: State): void;
  getSnapshot(): State;
}

export interface SessionOptions<S extends Store> {
  /** The renderer's props now. json-render keeps its first handlers, so they ask for the latest here. */
  latest(): { app: AppActions; telemetry?: Telemetry | undefined };
  /** json-render's `createStateStore`, from the web or the native package. */
  createStore(state: State): S;
  /** The screen's first state. */
  state: State;
  /** Told when skeletons should cover the data, and when they should go. */
  onWaiting(waiting: boolean): void;
  /** Told at once when a request starts and ends, so buttons stop taking presses meanwhile. */
  onRunning(running: boolean): void;
}

/**
 * What a screen keeps while it is shown: its state store, its action handlers and its telemetry.
 * The website's and the phone app's `ScreenRenderer` both use it. It holds no React, because the
 * two apps have their own copies of React, and a hook shared between them would load the wrong one.
 */
export function createScreenSession<S extends Store>({ latest, createStore, state, onWaiting, onRunning }: SessionOptions<S>) {
  const busy = createBusy(onWaiting, onRunning);
  const report: Telemetry = (event) => safeTelemetry(latest().telemetry)(event);
  const app: AppActions = {
    navigate: (to) => latest().app.navigate(to),
    toast: (message, tone) => latest().app.toast(message, tone),
    runMutation: (name, variables) => busy.track(latest().app.runMutation(name, variables)),
    showScreen: (screen) => latest().app.showScreen(screen),
  };
  const store = createStore(structuredClone(state));
  return {
    store,
    handlers: createActionHandlers(app, report),
    report,
    /** Gives the store the state of a new spec for the same screen. */
    show: (next: State) => store.update(stateUpdates(store.getSnapshot(), structuredClone(next))),
  };
}
