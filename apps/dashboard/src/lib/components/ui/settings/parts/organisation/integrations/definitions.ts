import type { IntegrationProviderValue } from "@reintersect/backend/schema";
import type { WorkspaceIntegrationDefinition } from "./types";
import GithubIcon from "./GithubIcon.svelte";
import LinearIcon from "./LinearIcon.svelte";

const DEFINITIONS = {
  Github: {
    provider: "Github",
    title: "GitHub",
    description:
      "Issues and PRs show up in conversations, and decisions can ship as pull requests.",
    icon: GithubIcon,
  },
  Linear: {
    provider: "Linear",
    title: "Linear",
    description:
      "Issues show up in conversations, and action items from decisions become Linear tasks.",
    icon: LinearIcon,
  },
} satisfies {
  readonly [P in IntegrationProviderValue]: WorkspaceIntegrationDefinition & {
    readonly provider: P;
  };
};

export const WORKSPACE_INTEGRATIONS: ReadonlyArray<WorkspaceIntegrationDefinition> =
  Object.values(DEFINITIONS);
