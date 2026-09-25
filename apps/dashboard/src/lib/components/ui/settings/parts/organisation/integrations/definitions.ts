import type { IntegrationProviderValue } from "@reintersect/backend/schema";
import type { WorkspaceIntegrationDefinition } from "./types";
import { m } from "@reintersect/copy/messages";
import GithubIcon from "./GithubIcon.svelte";
import GranolaIcon from "./GranolaIcon.svelte";
import LinearIcon from "./LinearIcon.svelte";

const DEFINITIONS = {
  Github: {
    provider: "Github",
    auth: "oauth",
    // i18n-ignore: product name
    title: "GitHub",
    description: m.settings_workspace_integrations_github_description(),
    icon: GithubIcon,
  },
  Linear: {
    provider: "Linear",
    auth: "oauth",
    // i18n-ignore: product name
    title: "Linear",
    description: m.settings_workspace_integrations_linear_description(),
    icon: LinearIcon,
  },
  Granola: {
    provider: "Granola",
    auth: "apiKey",
    // i18n-ignore: product name
    title: "Granola",
    description: m.settings_workspace_integrations_granola_description(),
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
