'use client';

import { useReportWebVitals } from 'next/web-vitals';
import { useCallback, useRef } from 'react';
import { CLIENT_HEADERS } from './client';

type Metric = Parameters<Parameters<typeof useReportWebVitals>[0]>[0];

/** Core Web Vitals and the two timings that explain them. Others are not sent. */
const SENT = new Set(['LCP', 'INP', 'CLS', 'FCP', 'TTFB']);

/**
 * Sends each Core Web Vitals measurement from this visit to /api/vitals, tagged with the screen
 * and layout version on show, so a slow or jumpy published version can be found in the BFF's log.
 */
export function WebVitals({ screenId, rev }: { screenId: string; rev: string }) {
  // Next.js asks for a callback that never changes, so the screen being shown is read from a ref.
  const screen = useRef({ screenId, rev });
  screen.current = { screenId, rev };
  const report = useCallback((metric: Metric) => {
    if (!SENT.has(metric.name)) return;
    const body = JSON.stringify({
      name: metric.name,
      value: metric.value,
      rating: metric.rating,
      id: metric.id,
      navigationType: metric.navigationType,
      ...screen.current,
      path: window.location.pathname,
    });
    // A beacon still arrives when the page is being closed, which is when CLS and INP are final.
    const blob = new Blob([body], { type: 'application/json' });
    if (!navigator.sendBeacon?.('/api/vitals', blob)) {
      void fetch('/api/vitals', { method: 'POST', body, keepalive: true, headers: { 'content-type': 'application/json', ...CLIENT_HEADERS } }).catch(() => undefined);
    }
  }, []);
  useReportWebVitals(report);
  return null;
}
