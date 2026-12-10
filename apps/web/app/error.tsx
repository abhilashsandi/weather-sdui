'use client';

export default function ErrorPage({ reset }: { reset: () => void }) {
  return (
    <div className="ui-alert ui-alert-danger" role="alert">
      <p className="ui-alert-title">This page could not be loaded</p>
      <p>The BFF did not answer. Check that it is running, then try again.</p>
      <button type="button" className="ui-button ui-button-primary" onClick={reset}>
        Try again
      </button>
    </div>
  );
}
