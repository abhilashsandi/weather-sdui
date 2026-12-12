'use client';

import { useRouter } from 'next/navigation';
import { startTransition } from 'react';

export default function ErrorPage({ reset }: { reset: () => void }) {
  const router = useRouter();
  // reset() alone only clears this boundary; the page's server part must be fetched again too.
  const retry = () =>
    startTransition(() => {
      router.refresh();
      reset();
    });
  return (
    <div className="ui-alert ui-alert-danger" role="alert">
      <p className="ui-alert-title">This page could not be loaded</p>
      <p>The BFF did not answer. Check that it is running, then try again.</p>
      <button type="button" className="ui-button ui-button-primary" onClick={retry}>
        Try again
      </button>
    </div>
  );
}
