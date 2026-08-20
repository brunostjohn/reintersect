import { readGithubInstallationState } from "@reintersect/effect/schema";
import { queries } from "@reintersect/zero";
import { Array, Option } from "effect";
import { useZeroQuery } from "$lib/components/zero";
import { toOwnedConnections } from "./ownedConnections";

class OwnedConnectionsStore {
  #query;
  #connections;
  #stale;
  #hasGithub;
  #githubInstallation;

  constructor() {
    this.#query = useZeroQuery(() => queries.integrations.integrationConnections({}));

    const rows = $derived(this.#query.current ?? []);

    this.#connections = $derived(toOwnedConnections(rows));
    this.#stale = $derived(Array.filter(this.#connections, ({ status }) => status === "EXPIRED"));
    this.#hasGithub = $derived(rows.some(({ provider }) => provider === "Github"));
    this.#githubInstallation = $derived(
      Option.flatMap(
        Array.findFirst(rows, ({ provider }) => provider === "Github"),
        ({ metadata }) => readGithubInstallationState(metadata),
      ),
    );
  }

  get connections() {
    return this.#connections;
  }

  get stale() {
    return this.#stale;
  }

  get githubNeedsSetup() {
    return (
      this.#hasGithub &&
      !Option.exists(this.#githubInstallation, ({ installationIds }) => installationIds.length > 0)
    );
  }

  get githubInstallRequested() {
    return Option.exists(
      this.#githubInstallation,
      ({ installationIds, requestedAt }) => installationIds.length === 0 && requestedAt !== null,
    );
  }
}

export const useOwnedConnections = () => new OwnedConnectionsStore();
