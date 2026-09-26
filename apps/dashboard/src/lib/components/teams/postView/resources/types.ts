import type { QueryResultType } from "@reintersect/database/zero";
import type {
  ConnectorResourceProviderValue,
  ExternalReferenceDetails,
} from "@reintersect/effect/schema";
import type { queries } from "@reintersect/zero";
import type { ResourceChipState } from "./resourceChip";

export type LinkedResource = NonNullable<
  QueryResultType<typeof queries.posts.thisPost>
>["resources"][number];

export type PostResourceGroup = "linked" | "related";

export interface ResourceRow {
  readonly provider: ConnectorResourceProviderValue;
  readonly externalRef: string;
  readonly url: string | null;
  readonly title: string;
  readonly savedTitle: string | null;
  readonly state: string | null;
  readonly stateType: string | null;
  readonly stateColor: string | null;
  readonly synced: boolean;
  readonly details: ExternalReferenceDetails | undefined;
  readonly group: PostResourceGroup;
  readonly chip: ResourceChipState;
  readonly reason: string | null;
}
