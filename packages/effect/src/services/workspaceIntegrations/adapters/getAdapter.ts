import type { IntegrationProvider } from "@reintersect/database";
import type { WorkspaceIntegrationAdapter } from "#services/workspaceIntegrations/adapters/adapterInterface";
import { Match } from "effect";
import { GithubWorkspaceAdapter } from "#services/workspaceIntegrations/adapters/github/index";
import { GranolaWorkspaceAdapter } from "#services/workspaceIntegrations/adapters/granola/index";
import { LinearWorkspaceAdapter } from "#services/workspaceIntegrations/adapters/linear/index";

export const getWorkspaceAdapter = (provider: IntegrationProvider): WorkspaceIntegrationAdapter =>
  Match.value(provider).pipe(
    Match.when("Github", () => GithubWorkspaceAdapter),
    Match.when("Linear", () => LinearWorkspaceAdapter),
    Match.when("Granola", () => GranolaWorkspaceAdapter),
    Match.exhaustive,
  );
