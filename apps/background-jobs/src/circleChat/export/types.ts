export const EXPORT_FEEDS = [
  "messages",
  "message-updates",
  "message-acts",
  "placements",
  "placement-inputs",
  "corrections",
  "cards",
  "card-tasks",
  "circle-tasks",
  "circle-statuses",
  "events",
  "proactive",
  "why-lines",
  "dm-messages",
  "dm-tasks",
  "dm-pair-states",
  "promise-events",
  "deletions",
] as const;

export type ExportFeed = (typeof EXPORT_FEEDS)[number];

export interface ExportScope {
  readonly organizationId: string;
  readonly optOuts: ReadonlyArray<string>;
}

export interface ExportCursor {
  readonly at: string;
  readonly key: string;
}

export interface PageRequest {
  readonly scope: ExportScope;
  readonly cursor: ExportCursor;
  readonly settleBefore: string;
  readonly settleKey: string;
  readonly limit: number;
}

export interface PageRow {
  readonly id: string;
  readonly at: Date;
}

export interface PersonName {
  readonly memberId: string;
  readonly variant: string;
}

export interface OrgPeople {
  readonly organizationId: string;
  readonly memberIds: ReadonlyArray<string>;
  readonly memberOfActor: ReadonlyMap<string, string>;
  readonly names: ReadonlyArray<PersonName>;
}

export interface Pseudonymiser {
  readonly person: (id: string) => string;
  readonly text: (window: string, text: string) => string;
  readonly json: (window: string, value: unknown) => unknown;
}

export interface FeedContext {
  readonly secret: string;
  readonly people: OrgPeople;
  readonly gone: ReadonlySet<string>;
}

export interface ExportPart {
  readonly key: string;
  readonly rows: number;
  readonly bytes: number;
  readonly sha256: string;
  readonly first: ExportCursor;
  readonly last: ExportCursor;
}

export interface FeedTarget {
  readonly feed: ExportFeed;
  readonly scope: ExportScope;
  readonly workspace: string;
  readonly run: string;
  readonly startedAt: string;
  readonly settleBefore: string;
}

export interface FeedExport {
  readonly feed: ExportFeed;
  readonly workspace: string;
  readonly rows: number;
  readonly parts: number;
}

export type ExportRunResult =
  | { readonly _tag: "NotConfigured"; readonly missing: "storage" | "hmac_secret" }
  | {
      readonly _tag: "Exported";
      readonly run: string;
      readonly feeds: ReadonlyArray<FeedExport>;
      readonly archived: number;
    };
