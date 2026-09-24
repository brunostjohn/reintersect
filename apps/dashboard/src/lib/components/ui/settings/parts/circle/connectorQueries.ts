import { Effect } from "effect";
import { eq, IntegrationsRPCClient } from "$lib/effect";

const CONNECTOR_LIST_STALE_TIME_MS = 5 * 60 * 1000;
const GRANOLA_FOLDERS_POLL_MS = 2000;

interface ConnectorQueryOptions {
  readonly orgId: string;
  readonly enabled: boolean;
}

interface ConnectorListExtra<Result> {
  readonly refetchInterval?: (query: { state: { data?: Result } }) => number | false;
}

const connectorList =
  <Result, Failure extends { readonly _tag: string }>(
    key: readonly [string, string],
    call: (client: IntegrationsRPCClient) => Effect.Effect<Result, Failure>,
    extra?: ConnectorListExtra<Result>,
  ) =>
  ({ orgId, enabled }: ConnectorQueryOptions) =>
    eq.queryOptions({
      queryKey: ["integrations", ...key, orgId],
      queryFn: Effect.fnUntraced(function* () {
        const client = yield* IntegrationsRPCClient;

        return yield* call(client);
      }),
      enabled,
      staleTime: CONNECTOR_LIST_STALE_TIME_MS,
      ...extra,
    });

export const linearTeamsQueryOptions = connectorList(["linear", "teams"], (client) =>
  client.ListWorkspaceLinearTeams(),
);

export const githubRepositoriesQueryOptions = connectorList(["github", "repositories"], (client) =>
  client.ListWorkspaceGithubRepositories(),
);

export const granolaFoldersQueryOptions = connectorList(
  ["granola", "folders"],
  (client) => client.ListGranolaFolders(),
  { refetchInterval: (query) => (query.state.data?.cached ? GRANOLA_FOLDERS_POLL_MS : false) },
);
