import type { ScreenTemplate } from '@weather-sdui/sdui-contract';

/** One screen in the registry: which version is live and which is the newest. */
export interface ScreenSummary {
  screenId: string;
  /** The version the app shows. */
  liveVersion: number;
  /** The newest saved version, live or not. */
  latestVersion: number;
  updatedAt: string;
  updatedBy: string;
}

/** A saved layout. Versions never change once saved; publishing only moves the live pointer. */
export interface ScreenVersion {
  screenId: string;
  version: number;
  template: ScreenTemplate;
  createdAt: string;
  createdBy: string;
  note: string;
  /** `seed`: loaded from the module's JSON file. `studio`: saved by a person. */
  source: 'seed' | 'studio';
}

export type AuditAction = 'seed' | 'save' | 'publish';

/** Who did what, kept for every change. */
export interface AuditEntry {
  screenId: string;
  at: string;
  by: string;
  action: AuditAction;
  version: number;
  note: string;
}

export interface SaveInput {
  screenId: string;
  /** Checked against the contract before it is stored. Its `rev` is set by the registry. */
  template: unknown;
  /** The newest version the editor started from. A different newest version means a conflict. */
  baseVersion: number;
  by: string;
  note?: string;
}

export interface PublishInput {
  screenId: string;
  version: number;
  by: string;
  note?: string;
}

/**
 * The screen registry. The BFF reads the live layout from it; the studio saves versions,
 * publishes one, and rolls back by publishing an older one.
 */
export interface ScreenRegistry {
  /** The live layout, or undefined when the screen is not in the registry. */
  live(screenId: string): Promise<ScreenVersion | undefined>;
  list(): Promise<ScreenSummary[]>;
  summary(screenId: string): Promise<ScreenSummary | undefined>;
  /** Every version, newest first. */
  versions(screenId: string): Promise<ScreenVersion[]>;
  version(screenId: string, version: number): Promise<ScreenVersion | undefined>;
  /** Saves a new version as a draft. Throws CONFLICT if someone saved since `baseVersion`. */
  save(input: SaveInput): Promise<ScreenVersion>;
  /** Makes a saved version live. Publishing an older version is a rollback. */
  publish(input: PublishInput): Promise<ScreenSummary>;
  /** Changes, newest first. */
  audit(screenId: string, limit?: number): Promise<AuditEntry[]>;
  /** Adds a screen as version 1, live, if the registry does not have it yet. */
  seed(template: unknown, by: string): Promise<boolean>;
}

export type RegistryErrorCode = 'CONFLICT' | 'NOT_FOUND' | 'INVALID';

export class RegistryError extends Error {
  constructor(
    readonly code: RegistryErrorCode,
    message: string,
    readonly problems: string[] = [],
  ) {
    super(message);
    this.name = 'RegistryError';
  }
}
