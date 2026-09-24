import type { IntegrationProviderValue } from "@reintersect/backend/schema";
import type { WorkspaceIntegrationDefinition } from "./types";
import GithubIcon from "./GithubIcon.svelte";
import GranolaIcon from "./GranolaIcon.svelte";
import LinearIcon from "./LinearIcon.svelte";

const DEFINITIONS = {
  Github: {
    provider: "Github",
    auth: "oauth",
    title: "GitHub",
    description:
      "Issues and PRs show up in conversations, and decisions can ship as pull requests.",
    icon: GithubIcon,
  },
  Linear: {
    provider: "Linear",
    auth: "oauth",
    title: "Linear",
    description:
      "Issues show up in conversations, and action items from decisions become Linear tasks.",
    icon: LinearIcon,
  },
  Granola: {
    provider: "Granola",
    auth: "apiKey",
    title: "Granola",
    description: "Meeting notes and transcripts become memory for the circles you choose.",
    icon: GranolaIcon,
  },
} satisfies {
  readonly [P in IntegrationProviderValue]: WorkspaceIntegrationDefinition & {
    readonly provider: P;
  };
};

const PROVIDER_PARAMS = {
  Github: "github",
  Linear: "linear",
  Granola: "granola",
} satisfies Record<IntegrationProviderValue, string>;

export const WORKSPACE_INTEGRATIONS: ReadonlyArray<WorkspaceIntegrationDefinition> =
  Object.values(DEFINITIONS);

const PROVIDERS_BY_PARAM = new Map(
  WORKSPACE_INTEGRATIONS.map(({ provider }) => [PROVIDER_PARAMS[provider], provider] as const),
);

export const workspaceIntegrationFor = (provider: IntegrationProviderValue) =>
  DEFINITIONS[provider];

export const providerParam = (provider: IntegrationProviderValue) => PROVIDER_PARAMS[provider];

export const providerFromParam = (param: string) => PROVIDERS_BY_PARAM.get(param) ?? null;

export const providerHref = (provider: IntegrationProviderValue) =>
  `/settings/workspace/integrations/${PROVIDER_PARAMS[provider]}`;
