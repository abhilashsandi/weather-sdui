import { ScreenSkeleton } from '@weather-sdui/ui-web/skeleton';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { Suspense, type ReactNode } from 'react';
import { allowed, fetchMe, fetchPages, fetchScreen, ForbiddenError } from '../../src/bff';
import { ModulePage } from '../../src/module-page';

interface Props {
  params: Promise<{ path: string[] }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

/** A screen that arrives within this time is sent as finished HTML; after it, a skeleton goes first. */
const WAIT_MS = 250;

/** The page title is the route's title, from its module.json or the studio, such as "Weather". */
export async function generateMetadata({ params }: Pick<Props, 'params'>): Promise<Metadata> {
  const path = `/${(await params).path.join('/')}`;
  const route = (await fetchPages()).find((item) => item.path === path);
  return { title: route?.title ?? 'Page not found' };
}

/** Every page. The route comes from a module.json or the studio, through the BFF; the screen from the BFF. */
export default async function Page({ params, searchParams }: Props) {
  const path = `/${(await params).path.join('/')}`;
  const route = (await fetchPages()).find((item) => item.path === path);
  if (!route) notFound();
  // A page this persona may not open says so. The BFF would refuse the screen anyway.
  if (!allowed(route, await fetchMe())) return <NeedsPersona title={route.title} />;
  // Query values become screen params, such as ?city=Austin&units=C.
  const query = Object.fromEntries(
    Object.entries(await searchParams).flatMap(([key, value]) => (typeof value === 'string' && value.length <= 200 ? [[key, value]] : [])),
  );
  const page = fetchScreen(route.screenId, query).then(
    // A new persona can mean a different layout: a new key starts the page again from it.
    (screen) => <ModulePage key={screen.rev} moduleId={route.module} widgets={route.widgets} initial={screen} />,
    (error: unknown) => {
      if (error instanceof ForbiddenError) return <NeedsPersona title={route.title} />;
      throw error;
    },
  );
  const inTime = await Promise.race([page, new Promise<undefined>((resolve) => setTimeout(resolve, WAIT_MS, undefined))]);
  if (inTime) return inTime;
  return (
    <Suspense fallback={<Waiting />}>
      <Arriving page={page} />
    </Suspense>
  );
}

/** What a person sees on a page their persona may not open. */
const NeedsPersona = ({ title }: { title: string }) => (
  <div className="ui-alert ui-alert-warning" role="alert">
    <p className="ui-alert-title">{title} needs another persona</p>
    <p>Choose Expert in &ldquo;Signed in as&rdquo; at the top of the page to open it.</p>
  </div>
);

const Arriving = async ({ page }: { page: Promise<ReactNode> }) => page;

const Waiting = () => (
  <>
    <ScreenSkeleton />
    <noscript>This page is taking a while, and needs JavaScript to finish loading. Reload it to try again.</noscript>
  </>
);
