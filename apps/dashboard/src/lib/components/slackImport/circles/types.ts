import type {
  CirclesConfirmation,
  SlackImportChannelRow,
  SlackImportGroupRow,
} from "$lib/components/slackImport/types";
import type { SKIP_REASON_ORDER } from "./circleDraftGroup";

export type CircleSkipReason = NonNullable<SlackImportChannelRow["skipReason"]>;

export type ShownSkipReason = (typeof SKIP_REASON_ORDER)[number];

export type CircleDraftChannel = Pick<
  SlackImportChannelRow,
  | "id"
  | "name"
  | "topic"
  | "purpose"
  | "memberSlackIds"
  | "groupId"
  | "skipReason"
  | "isPrivate"
  | "isGeneral"
  | "decision"
  | "proposedReason"
>;

export type CircleDraftGroupSource = Pick<
  SlackImportGroupRow,
  "id" | "name" | "emoji" | "isGeneral" | "proposedReason" | "teamId"
>;

export interface CirclesDraftSource {
  readonly groups: readonly CircleDraftGroupSource[];
  readonly channels: readonly CircleDraftChannel[];
}

export interface CircleDraftGroup {
  readonly key: string;
  readonly groupId: string;
  readonly name: string;
  readonly emoji: string;
  readonly included: boolean;
  readonly isGeneral: boolean;
  readonly reason: string | null;
  readonly existingTeamId: string | null;
  readonly teamId: string;
  readonly teamMemberId: string;
}

export type CirclePlacement =
  | { readonly kind: "group"; readonly key: string }
  | { readonly kind: "fold"; readonly key: string };

export interface CircleFold {
  readonly channel: CircleDraftChannel;
  readonly group: CircleDraftGroup;
}

export interface FoldOptions {
  readonly channelId: string;
  readonly key: string;
}

export type ConfirmedGroup = CirclesConfirmation["groups"][number];

export interface SkippedChannelGroup {
  readonly reason: ShownSkipReason;
  readonly channels: readonly CircleDraftChannel[];
}
