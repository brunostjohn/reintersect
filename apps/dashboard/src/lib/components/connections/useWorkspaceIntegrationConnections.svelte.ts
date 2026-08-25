import { queries } from "@reintersect/zero";
import { useZeroQuery } from "$lib/components/zero";
import { toWorkspaceIntegrationConnections } from "./ownedConnections";

class WorkspaceIntegrationConnectionsStore {
  #query;
  #connections;

  constructor() {
    this.#query = useZeroQuery(() => queries.integrations.workspaceIntegrations({}));

    const rows = $derived(this.#query.current ?? []);

    this.#connections = $derived(toWorkspaceIntegrationConnections(rows));
  }

  get connections() {
    return this.#connections;
  }
}

export const useWorkspaceIntegrationConnections = () => new WorkspaceIntegrationConnectionsStore();
