import { notFound } from 'next/navigation';
import { fetchScreen } from '../../src/bff';
import { ModulePage } from '../../src/module-page';
import { routes } from '../../src/modules';

interface Props {
  params: Promise<{ path: string[] }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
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
  const screen = await fetchScreen(route.screen, query);
  return <ModulePage moduleId={route.module} widgets={route.widgets} initial={screen} />;
}
