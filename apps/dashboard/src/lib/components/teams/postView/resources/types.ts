import type { QueryResultType } from "@reintersect/database/zero";
import type { IntegrationProviderValue } from "@reintersect/effect/schema";
import type { queries } from "@reintersect/zero";
import type { ResourceChipState } from "./resourceChip";

export type LinkedResource = NonNullable<
  QueryResultType<typeof queries.posts.thisPost>
>["resources"][number];

export type PostResourceGroup = "linked" | "related";

export interface ResourceRow {
  readonly provider: IntegrationProviderValue;
  readonly externalRef: string;
  readonly url: string | null;
  readonly title: string;
  readonly savedTitle: string | null;
  readonly state: string | null;
  readonly stateType: string | null;
  readonly stateColor: string | null;
  readonly synced: boolean;
  readonly group: PostResourceGroup;
  readonly chip: ResourceChipState;
  readonly reason: string | null;
}
