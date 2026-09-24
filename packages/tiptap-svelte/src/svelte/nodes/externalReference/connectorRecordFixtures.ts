import type {
  ExternalReferenceDetails,
  LinearCycleDetails,
  LinearProjectDetails,
} from "@reintersect/effect/schema";
import type { ConnectorResourceRow } from "./connectorRow";
import {
  connectorResourceLabel,
  connectorResourceRefDetails,
  externalRefOfTarget,
  parseExternalReferenceUrl,
  snapshotOfReferenceDetails,
} from "@reintersect/effect/schema";

export const LINEAR_PROJECT_DETAILS: LinearProjectDetails = {
  provider: "linear",
  kind: "project",
  id: "9f2a1c",
  name: "Mobile reliability",
  url: "https://linear.app/acme/project/mobile-reliability-9f2a1c",
  description: "Keep the composer usable on flaky connections.",
  state: "started",
  progress: 0.42,
  lead: "Jordan Lee",
  startDate: "2026-09-01",
  targetDate: "2026-10-15",
  teams: ["Product"],
  issueCount: 18,
};

export const LINEAR_CYCLE_DETAILS: LinearCycleDetails = {
  provider: "linear",
  kind: "cycle",
  id: "REI-12",
  name: "Cycle 12",
  number: 12,
  url: "https://linear.app/acme/team/REI/cycle/12",
  startsAt: "2026-09-01T00:00:00.000Z",
  endsAt: "2026-09-15T00:00:00.000Z",
  progress: 0.6,
  team: "Reintersect",
  issueCounts: { total: 20, completed: 12 },
};

export interface ConnectorRecordFixture extends ConnectorResourceRow {
  readonly id: string;
  readonly organizationId: string;
}

export interface ConnectorRecordOverrides {
  readonly organizationId?: string;
  readonly goneAt?: number | null;
  readonly syncedAt?: number | null;
  readonly title?: string;
}

const INTEGRATION_PROVIDERS = {
  github: "Github",
  granola: "Granola",
  linear: "Linear",
} as const;

const millisecondsOf = (value: Date | null) => (value === null ? null : value.getTime());

export const connectorRecordOf = (
  details: ExternalReferenceDetails,
  overrides: ConnectorRecordOverrides = {},
): ConnectorRecordFixture => {
  const target = parseExternalReferenceUrl(details.url ?? "");
  if (!target) throw new Error(`Fixture details carry no addressable url: ${details.url}`);

  const snapshot = snapshotOfReferenceDetails(details);
  const externalRef = externalRefOfTarget(target);

  return {
    id: `record-${externalRef}`,
    organizationId: overrides.organizationId ?? "workspace-1",
    provider: INTEGRATION_PROVIDERS[details.provider],
    externalRef,
    url: snapshot.url,
    title: overrides.title ?? snapshot.title,
    description: snapshot.description,
    state: snapshot.state,
    authorLogin: snapshot.authorLogin,
    authorName: snapshot.authorName,
    authorAvatarUrl: snapshot.authorAvatarUrl,
    externalCreatedAt: millisecondsOf(snapshot.externalCreatedAt),
    externalUpdatedAt: millisecondsOf(snapshot.externalUpdatedAt),
    details: snapshot.details,
    syncedAt: overrides.syncedAt === undefined ? Date.now() : overrides.syncedAt,
    goneAt: overrides.goneAt ?? null,
  };
};

export const placeholderRecordOf = (
  details: ExternalReferenceDetails,
  overrides: ConnectorRecordOverrides = {},
): ConnectorRecordFixture => {
  const record = connectorRecordOf(details, { ...overrides, syncedAt: null });

  return {
    ...record,
    title: overrides.title ?? connectorResourceLabel(record.externalRef),
    description: "",
    state: null,
    externalCreatedAt: null,
    externalUpdatedAt: null,
    details: connectorResourceRefDetails({
      provider: record.provider,
      externalRef: record.externalRef,
      url: record.url,
    }),
  };
};

export interface ReferenceMemberFixture {
  readonly id: string;
  readonly user: {
    readonly email: string;
    readonly firstName: string | null;
    readonly image: string | null;
    readonly lastName: string | null;
    readonly name: string | null;
  };
}

export interface ReferenceZeroState {
  readonly orgId: string;
  readonly row?: ConnectorRecordFixture | undefined;
  readonly rows?: readonly ConnectorRecordFixture[];
  readonly members?: readonly ReferenceMemberFixture[];
  readonly complete?: boolean;
}

const queryKind = (args: unknown) => {
  if (typeof args !== "object" || args === null) return "members";
  if ("externalRef" in args) return "record";

  return "provider" in args ? "search" : "members";
};

export const referenceZeroContext = (
  read: () => ReferenceZeroState,
  onQuery?: (args: unknown) => void,
) => ({
  clientID: "reference-fixture",
  get context() {
    return { memberId: "member-fixture", orgId: read().orgId, userId: "user-fixture" };
  },
  current: { preload: () => ({ complete: Promise.resolve(), cleanup: () => undefined }) },
  destroyView: () => undefined,
  materialize: (_query: unknown, _refetch: unknown, _options: unknown, args: unknown) => {
    const kind = queryKind(args);
    if (kind === "search") onQuery?.(args);

    return {
      get current() {
        const state = read();
        if (kind === "record") return state.row;

        return kind === "search" ? (state.rows ?? []) : (state.members ?? []);
      },
      get details() {
        return { type: read().complete === false ? "unknown" : "complete" };
      },
      destroy: () => undefined,
      updateTTL: () => undefined,
    };
  },
});
