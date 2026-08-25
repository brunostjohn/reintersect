import type { ConnectionScope } from "@reintersect/backend/schema";
import type { OwnedConnectionRow, WorkspaceIntegrationConnectionRow } from "./ownedConnections";
import { useOwnedConnections } from "./useOwnedConnections.svelte";
import { useWorkspaceIntegrationConnections } from "./useWorkspaceIntegrationConnections.svelte";

export interface ScopedConnections {
  readonly owned: ReadonlyArray<OwnedConnectionRow>;
  readonly workspaceIntegrations: ReadonlyArray<WorkspaceIntegrationConnectionRow>;
  readonly stale: ReadonlyArray<OwnedConnectionRow>;
}

const NO_OWNED: ReadonlyArray<OwnedConnectionRow> = [];
const NO_WORKSPACE: ReadonlyArray<WorkspaceIntegrationConnectionRow> = [];

export const useScopedConnections = (connectionScope: ConnectionScope): ScopedConnections => {
  if (connectionScope === "workspace") {
    // biome-ignore lint/correctness/useHookAtTopLevel: a Svelte rune store, not a React hook — the scope is fixed for the component's lifetime
    const workspace = useWorkspaceIntegrationConnections();

    return {
      owned: NO_OWNED,
      get workspaceIntegrations() {
        return workspace.connections;
      },
      stale: NO_OWNED,
    };
  }

  // biome-ignore lint/correctness/useHookAtTopLevel: a Svelte rune store, not a React hook — the scope is fixed for the component's lifetime
  const owned = useOwnedConnections();

  return {
    get owned() {
      return owned.connections;
    },
    workspaceIntegrations: NO_WORKSPACE,
    get stale() {
      return owned.stale;
    },
  };
};
