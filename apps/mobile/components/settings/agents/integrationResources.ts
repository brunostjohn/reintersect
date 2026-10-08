import type { IntegrationProviderValue } from "@reintersect/backend/schema";
import { Effect } from "effect";
import { IntegrationsRPCClient } from "@/lib/effect/rpc";

export const readIntegrationResources = Effect.fnUntraced(function* (
  provider: IntegrationProviderValue,
) {
  const client = yield* IntegrationsRPCClient;
  if (provider === "Github") {
    const { repositories } = yield* client.ListWorkspaceGithubRepositories();
    return repositories.map((row) => ({ id: String(row.id), name: row.fullName }));
  }
  if (provider === "Linear") {
    const { teams } = yield* client.ListWorkspaceLinearTeams();
    return teams.map((row) => ({ id: row.id, name: row.name }));
  }
  const { folders } = yield* client.ListGranolaFolders();
  return folders.map((row) => ({ id: row.id, name: row.name }));
});
