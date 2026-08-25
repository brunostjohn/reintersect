import { queries } from "@reintersect/zero";
import { Array } from "effect";
import { useZeroQuery } from "$lib/components/zero";
import { toOwnedConnections } from "./ownedConnections";

class OwnedConnectionsStore {
  #query;
  #connections;
  #stale;

  constructor() {
    this.#query = useZeroQuery(() => queries.integrations.integrationConnections({}));

    const rows = $derived(this.#query.current ?? []);

    this.#connections = $derived(toOwnedConnections(rows));
    this.#stale = $derived(Array.filter(this.#connections, ({ status }) => status === "EXPIRED"));
  }

  get connections() {
    return this.#connections;
  }

  get stale() {
    return this.#stale;
  }
}

export const useOwnedConnections = () => new OwnedConnectionsStore();
