import type { FollowUpKind } from "@reintersect/zero/mutations";
import { Array, Option, pipe } from "effect";

export type FollowUpMessageKey = "dmMessageId" | "chatMessageId";

export interface FollowUpSource {
  readonly id: string;
  readonly kind: FollowUpKind;
  readonly dueAt: number;
  readonly status: string;
  readonly dmMessageId: string | null;
  readonly chatMessageId: string | null;
  readonly teamId: string | null;
}

export interface ChatFollowUp {
  readonly id: string;
  readonly messageId: string;
  readonly kind: FollowUpKind;
  readonly dueAt: number;
}

export type ChatFollowUpLookup = ReadonlyMap<string, ChatFollowUp>;

interface FollowUpLookupOptions {
  readonly rows: ReadonlyArray<FollowUpSource>;
  readonly key: FollowUpMessageKey;
  readonly teamId?: string;
}

export const followUpsByMessage = ({
  rows,
  key,
  teamId,
}: FollowUpLookupOptions): ChatFollowUpLookup =>
  new Map(
    Array.filterMap(rows, (row) =>
      pipe(
        Option.fromNullable(row[key]),
        Option.filter(
          () => row.status === "pending" && (teamId === undefined || row.teamId === teamId),
        ),
        Option.map(
          (messageId) =>
            [messageId, { id: row.id, messageId, kind: row.kind, dueAt: row.dueAt }] as const,
        ),
      ),
    ),
  );

export interface CircleMembershipSource {
  readonly disabled: boolean;
  readonly joinedAt: number | null;
}

export const isJoinedCircleMember = (membership: CircleMembershipSource | null | undefined) =>
  membership != null && !membership.disabled && membership.joinedAt !== null;

interface FollowUpKindOptions {
  readonly ownMessage: boolean;
  readonly noteToSelf: boolean;
}

export const followUpKindFor = ({ ownMessage, noteToSelf }: FollowUpKindOptions): FollowUpKind =>
  ownMessage && !noteToSelf ? "noReplyBy" : "remindMe";
