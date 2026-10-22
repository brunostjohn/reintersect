import type { DiscoverBackfillOptions } from "./types";
import { Effect } from "effect";
import { SEALED_TABLES } from "./encryptionKeyRotationTables";
import { workspaceFilter } from "./mediaDiscovery";

export const discoverSealedTables = Effect.fn("backfills.encryptionKeyRotation.discover")(
  function* (request: DiscoverBackfillOptions) {
    const workspaces = workspaceFilter(request.scope);
    const scopedWorkspaceIds = request.scope.kind === "all" ? [] : [...request.scope.workspaceIds];

    const items = yield* Effect.forEach(SEALED_TABLES, (table) =>
      Effect.gen(function* () {
        const rows = yield* table.count(workspaces);
        const outOfScope = table.global && workspaces !== undefined;

        return {
          kind: "table",
          id: table.table,
          workspaceIds: table.global ? [] : scopedWorkspaceIds,
          attributes: {
            key: table.key,
            rows,
            ...(outOfScope ? { skipReason: "global_table" } : {}),
          },
        };
      }),
    );

    return { items, nextCursor: null };
  },
);
