import type { ConnectorToolsIndexDocument } from "#types/index";
import { createHash } from "node:crypto";
import { Array, HashMap, HashSet, Option, Order, pipe } from "effect";

const FINGERPRINT_FIELDS = [
  "slug",
  "source",
  "toolkit",
  "toolkitName",
  "name",
  "description",
  "argumentNames",
  "argumentText",
  "tags",
  "readOnly",
  "destructive",
  "deprecated",
  "version",
  "noAuth",
  "organizationId",
  "connectorId",
  "requiresApproval",
  "inputSchemaJson",
] as const satisfies ReadonlyArray<keyof ConnectorToolsIndexDocument>;

export const documentFingerprint = (document: ConnectorToolsIndexDocument) =>
  JSON.stringify(Array.map(FINGERPRINT_FIELDS, (field) => document[field]));

export type ToolkitGuardReason = "empty-fetch" | "large-drop";

export interface ToolkitGuard {
  readonly reason: ToolkitGuardReason;
  readonly fingerprint: string;
  readonly confirmed: boolean;
}

export interface ToolkitSyncPlan {
  readonly upserts: ReadonlyArray<ConnectorToolsIndexDocument>;
  readonly deletions: ReadonlyArray<string>;
  readonly removable: ReadonlyArray<string>;
  readonly guard: Option.Option<ToolkitGuard>;
}

export interface PlanToolkitSyncOptions {
  readonly fetched: ReadonlyArray<ConnectorToolsIndexDocument>;
  readonly existing: ReadonlyArray<ConnectorToolsIndexDocument>;
  readonly previousDrop: Option.Option<string>;
}

const dropFingerprint = (ids: ReadonlyArray<string>) =>
  createHash("sha256")
    .update(Array.join(Array.sort(ids, Order.string), "\n"))
    .digest("hex");

interface GuardInput {
  readonly fetched: ReadonlyArray<ConnectorToolsIndexDocument>;
  readonly existing: ReadonlyArray<ConnectorToolsIndexDocument>;
  readonly removable: ReadonlyArray<string>;
}

const guardReasonOf = ({ fetched, existing, removable }: GuardInput) => {
  if (existing.length === 0) return Option.none<ToolkitGuardReason>();
  if (fetched.length === 0) return Option.some<ToolkitGuardReason>("empty-fetch");
  if (removable.length * 2 > existing.length) return Option.some<ToolkitGuardReason>("large-drop");

  return Option.none<ToolkitGuardReason>();
};

export interface DiffDocumentsOptions {
  readonly fetched: ReadonlyArray<ConnectorToolsIndexDocument>;
  readonly existing: ReadonlyArray<ConnectorToolsIndexDocument>;
}

export const diffDocuments = ({ fetched, existing }: DiffDocumentsOptions) => {
  const fetchedIds = HashSet.fromIterable(Array.map(fetched, (document) => document.id));
  const existingById = HashMap.fromIterable(
    Array.map(existing, (document) => [document.id, documentFingerprint(document)] as const),
  );

  return {
    upserts: Array.filter(fetched, (document) =>
      Option.match(HashMap.get(existingById, document.id), {
        onNone: () => true,
        onSome: (fingerprint) => fingerprint !== documentFingerprint(document),
      }),
    ),
    removable: pipe(
      existing,
      Array.map((document) => document.id),
      Array.filter((id) => !HashSet.has(fetchedIds, id)),
      Array.sort(Order.string),
    ),
  };
};

export const planToolkitSync = ({
  fetched,
  existing,
  previousDrop,
}: PlanToolkitSyncOptions): ToolkitSyncPlan => {
  const { upserts, removable } = diffDocuments({ fetched, existing });
  const guard = Option.map(
    guardReasonOf({ fetched, existing, removable }),
    (reason): ToolkitGuard => {
      const fingerprint = dropFingerprint(removable);

      return {
        reason,
        fingerprint,
        confirmed: Option.exists(previousDrop, (previous) => previous === fingerprint),
      };
    },
  );
  const deletable = Option.match(guard, {
    onNone: () => true,
    onSome: ({ confirmed }) => confirmed,
  });

  return { upserts, deletions: deletable ? removable : [], removable, guard };
};
