import { ScreenSkeleton } from '@weather-sdui/ui-web/skeleton';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { Suspense, type ReactNode } from 'react';
import { fetchScreen } from '../../src/bff';
import { ModulePage } from '../../src/module-page';
import { routes } from '../../src/modules';

interface Props {
  params: Promise<{ path: string[] }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

/** A screen that arrives within this time is sent as finished HTML; after it, a skeleton goes first. */
const WAIT_MS = 250;

/** The page title is the route's title from its module.json, such as "Weather". */
export async function generateMetadata({ params }: Pick<Props, 'params'>): Promise<Metadata> {
  const path = `/${(await params).path.join('/')}`;
  const route = routes.find((item) => item.path === path);
  return { title: route?.title ?? 'Page not found' };
}

/** Every module page. The route comes from a module.json; the screen from the BFF. */
export default async function Page({ params, searchParams }: Props) {
  const path = `/${(await params).path.join('/')}`;
  const route = routes.find((item) => item.path === path);
  if (!route) notFound();
  // Query values become screen params, such as ?city=Austin&units=C.
  const query = Object.fromEntries(
    Object.entries(await searchParams).flatMap(([key, value]) => (typeof value === 'string' && value.length <= 200 ? [[key, value]] : [])),
  );
  const page = fetchScreen(route.screen, query).then((screen) => <ModulePage moduleId={route.module} widgets={route.widgets} initial={screen} />);
  const inTime = await Promise.race([page, new Promise<undefined>((resolve) => setTimeout(resolve, WAIT_MS, undefined))]);
  if (inTime) return inTime;
  return (
    <Suspense fallback={<Waiting />}>
      <Arriving page={page} />
    </Suspense>
  );
}

const Arriving = async ({ page }: { page: Promise<ReactNode> }) => page;

const Waiting = () => (
  <>
    <ScreenSkeleton />
    <noscript>This page is taking a while, and needs JavaScript to finish loading. Reload it to try again.</noscript>
  </>
);
