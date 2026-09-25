import type { IntegrationProviderValue } from "@reintersect/backend/schema";
import { m } from "@reintersect/copy/messages";
import { GRANOLA_WORKSPACE_FOLDER_ID } from "@reintersect/effect/schema";

const LINK_COUNTS = {
  Github: (count: number) => m.common_counts_repositories({ count }),
  Linear: (count: number) => m.settings_workspace_link_summary_teams({ count }),
  Granola: (count: number) => m.settings_workspace_link_summary_folders({ count }),
} satisfies Record<IntegrationProviderValue, (count: number) => string>;

export interface LinkSummaryRow {
  readonly externalName: string | null;
  readonly externalId?: string;
}

export const describeLinks = (
  provider: IntegrationProviderValue,
  links: ReadonlyArray<LinkSummaryRow>,
) => {
  const linkCount = LINK_COUNTS[provider];

  if (links.length === 0) return m.settings_workspace_link_summary_nothing_linked();
  if (
    provider === "Granola" &&
    links.some((link) => link.externalId === GRANOLA_WORKSPACE_FOLDER_ID)
  ) {
    return m.settings_workspace_granola_everything_title();
  }
  if (links.length === 1) return links[0].externalName ?? linkCount(1);

  return linkCount(links.length);
};
