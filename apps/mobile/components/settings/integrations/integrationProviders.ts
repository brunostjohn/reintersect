import type { IntegrationProviderValue } from "@reintersect/effect/schema";
import { m } from "@reintersect/copy/messages";
import { integrationProviderFromSlug } from "@reintersect/effect/schema";
import { Option } from "effect";

export const INTEGRATION_PROVIDERS = ["Github", "Linear", "Granola"] as const;

export const HISTORY_OPTIONS = [30, 90, 365] as const;

export const providerParam = (provider: IntegrationProviderValue) => provider.toLowerCase();

export const providerFromParam = (param: string | undefined) =>
  Option.getOrUndefined(integrationProviderFromSlug(param ?? ""));

export const providerDescription = (provider: IntegrationProviderValue) => {
  if (provider === "Github") return m.settings_workspace_integrations_github_description();
  if (provider === "Linear") return m.settings_workspace_integrations_linear_description();
  return m.settings_workspace_integrations_granola_description();
};

export const providerConnectPrompt = (
  provider: IntegrationProviderValue,
  providerLabel: string,
) => {
  if (provider === "Github")
    return m.settings_workspace_integrations_connect_prompt_github({ providerLabel });
  if (provider === "Linear")
    return m.settings_workspace_integrations_connect_prompt_linear({ providerLabel });
  return m.settings_workspace_integrations_connect_prompt_granola({ providerLabel });
};

export const providerEveryoneDescription = (provider: IntegrationProviderValue) => {
  if (provider === "Github") return m.settings_workspace_integrations_everyone_github();
  if (provider === "Linear") return m.settings_workspace_integrations_everyone_linear();
  return m.settings_workspace_integrations_everyone_granola();
};

export const providerCircleSection = (provider: IntegrationProviderValue) => {
  if (provider === "Github") return m.settings_circle_integration_github_section();
  if (provider === "Linear") return m.settings_circle_integration_linear_section();
  return m.settings_circle_integration_granola_section();
};

export const commentBackLabel = (provider: IntegrationProviderValue) =>
  m.settings_circle_link_list_comment_back_label({
    commentBackNoun:
      provider === "Github"
        ? m.settings_circle_github_comment_back_noun()
        : m.settings_circle_linear_comment_back_noun(),
  });

export const resourcesEmptyLine = (provider: IntegrationProviderValue) =>
  provider === "Granola"
    ? m.settings_workspace_granola_folders_empty()
    : m.settings_agents_repositories_empty();
