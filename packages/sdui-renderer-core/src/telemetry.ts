export interface TelemetryEvent {
  /** node_fallback: drawn as its fallback. prop_ignored: drawn without a prop this app does not know. */
  type: 'node_unsupported' | 'node_fallback' | 'node_invalid' | 'node_dropped' | 'prop_ignored' | 'action_invalid' | 'action_failed';
  nodeId?: string;
  message?: string;
}

export type Telemetry = (event: TelemetryEvent) => void;

/** Reporting must never break rendering or an action. */
export const safeTelemetry =
  (telemetry: Telemetry | undefined): Telemetry =>
  (event) => {
    try {
      telemetry?.(event);
    } catch {
      // Nothing safe is left to report it to.
    }
  };
