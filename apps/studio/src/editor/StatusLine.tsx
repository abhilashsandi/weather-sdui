export type Status = { tone: 'success' | 'danger' | 'info'; text: string; action?: { label: string; run(): void } } | undefined;

/** The result of the last action, read out by screen readers. */
export function StatusLine({ status }: { status: Status }) {
  return (
    // tabIndex -1: after an action removes the button that had focus, focus moves here.
    <div id="studio-status" className="studio-status" role="status" tabIndex={-1}>
      {status && (
        <p className={`status status-${status.tone}`}>
          {status.text}
          {status.action && (
            <button type="button" className="link-button" onClick={status.action.run}>
              {status.action.label}
            </button>
          )}
        </p>
      )}
    </div>
  );
}
