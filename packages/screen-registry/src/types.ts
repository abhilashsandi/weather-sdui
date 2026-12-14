import type { ScreenTemplate } from '@weather-sdui/sdui-contract';

/** One screen in the registry: which version is live and which is the newest. */
export interface ScreenSummary {
  screenId: string;
  /** The version the app shows. 0 for a new screen that has not been published yet. */
  liveVersion: number;
  /** The newest saved version, live or not. */
  latestVersion: number;
  updatedAt: string;
  updatedBy: string;
}

/** Where a version is in its life: saved, then published (live now or before), then retired. */
export type VersionStatus = 'draft' | 'published' | 'retired';

/**
 * A saved layout. Its layout never changes once saved; publishing moves the live pointer and
 * marks it published, and retiring takes it out of use for good.
 */
export interface ScreenVersion {
  screenId: string;
  version: number;
  template: ScreenTemplate;
  /** `sha256:` and the SHA-256 of the layout without its `rev`: the same layout, the same hash. */
  hash: string;
  /** The oldest renderer version that can draw it, from the components it uses. */
  minRenderer: string;
  status: VersionStatus;
  /** The version that was live when this one was first published: where a rollback goes. */
  previous?: number;
  createdAt: string;
  createdBy: string;
  note: string;
  /** `seed`: loaded from the module's JSON file. `studio`: saved by a person. */
  source: 'seed' | 'studio' | 'file';
}

export type AuditAction = 'seed' | 'create' | 'save' | 'publish' | 'unpublish' | 'retire' | 'delete';

/** Who did what, kept for every change. */
export interface AuditEntry {
  screenId: string;
  at: string;
  by: string;
  action: AuditAction;
  version: number;
  note: string;
  /** The request that made the change, to find it in the logs. */
  correlationId?: string;
}

export interface SaveInput {
  screenId: string;
  /** Checked against the contract before it is stored. Its `rev` is set by the registry. */
  template: unknown;
  /** The newest version the editor started from. A different newest version means a conflict. */
  baseVersion: number;
  by: string;
  note?: string;
  correlationId?: string;
  /** `file`: a changed layout file from a module's `screens/` folder. Default `studio`. */
  source?: 'studio' | 'file';
}

/** A new screen, such as a page made in the studio. */
export interface CreateInput {
  screenId: string;
  template: unknown;
  by: string;
  note?: string;
  correlationId?: string;
}

export interface PublishInput {
  screenId: string;
  version: number;
  by: string;
  note?: string;
  correlationId?: string;
}

/** Retiring takes a version out of use; the live version cannot be retired. */
export type RetireInput = PublishInput;

/** Taking a screen down, or deleting it: the screen, who, and why. */
export interface RemoveInput {
  screenId: string;
  by: string;
  note?: string;
  correlationId?: string;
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
  /**
   * Adds a new screen with its layout as version 1, a draft: nothing is live until it is
   * published, so `liveVersion` is 0. Throws CONFLICT if the screen exists.
   */
  create(input: CreateInput): Promise<ScreenVersion>;
  /** Saves a new version as a draft. Throws CONFLICT if someone saved since `baseVersion`. */
  save(input: SaveInput): Promise<ScreenVersion>;
  /** Makes a saved version live. Publishing an older version is a rollback. Retired ones cannot be. */
  publish(input: PublishInput): Promise<ScreenSummary>;
  /** Marks a version retired: never served again. Refused for the live version. */
  retire(input: RetireInput): Promise<ScreenVersion>;
  /**
   * Takes a screen down: nothing is live (`liveVersion` 0), and every version is kept, so
   * publishing one puts it back. Throws INVALID if nothing is live.
   */
  unpublish(input: RemoveInput): Promise<ScreenSummary>;
  /**
   * Deletes a screen and all its versions, for good. Only a screen that is not live: take it down
   * first. Its change log is kept, with a `delete` entry. Throws INVALID if it is live.
   */
  remove(input: RemoveInput): Promise<void>;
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
