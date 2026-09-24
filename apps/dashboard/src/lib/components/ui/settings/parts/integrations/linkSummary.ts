import type { IntegrationProviderValue } from "@reintersect/backend/schema";
import { GRANOLA_WORKSPACE_FOLDER_ID } from "@reintersect/effect/schema";

const LINK_NOUNS = {
  Github: { one: "repository", many: "repositories" },
  Linear: { one: "team", many: "teams" },
  Granola: { one: "folder", many: "folders" },
} satisfies Record<IntegrationProviderValue, { readonly one: string; readonly many: string }>;

export interface LinkSummaryRow {
  readonly externalName: string | null;
  readonly externalId?: string;
}

export const describeLinks = (
  provider: IntegrationProviderValue,
  links: ReadonlyArray<LinkSummaryRow>,
) => {
  const { one, many } = LINK_NOUNS[provider];

  if (links.length === 0) return "Nothing linked yet";
  if (
    provider === "Granola" &&
    links.some((link) => link.externalId === GRANOLA_WORKSPACE_FOLDER_ID)
  ) {
    return "Everything";
  }
  if (links.length === 1) return links[0].externalName ?? `1 ${one}`;

  return `${links.length} ${many}`;
};
