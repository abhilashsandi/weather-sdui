import type { ModuleManifest } from '@weather-sdui/sdui-contract';
import type { ComponentType } from 'react';

/** Props every hand-built widget gets: what the screen above it was built for. */
export interface WidgetProps {
  params: Record<string, string>;
}

/** What a module's `web` entry exports. The web app loads it without knowing the module. */
export interface WebModule {
  manifest: ModuleManifest;
  /** GraphQL documents for the mutations its screens may call, by name. */
  mutations: Record<string, string>;
  /** Hand-built widgets, by the names used in `module.json`. */
  widgets: Record<string, ComponentType<WidgetProps>>;
}
