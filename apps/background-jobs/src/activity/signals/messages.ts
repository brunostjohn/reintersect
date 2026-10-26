import type { ConversationSnapshot } from "./conversation";
import { PrismaService } from "@reintersect/database";
import { decodeUlidTime } from "@reintersect/database/ulid";
import { Array, Effect, HashMap, Option } from "effect";

interface Placed<Subject extends string, Stream extends string> {
  readonly subject: { readonly kind: Subject; readonly id: string };
  readonly position: {
    readonly streamKind: Stream;
    readonly streamId: string;
    readonly key: string;
  };
}

type MessagePlace = Placed<"conversation", "conversation"> | Placed<"chatMessage", "circleChat">;

export interface MessageOccurrence {
  readonly place: MessagePlace;
  readonly messageId: string;
  readonly teamId: string | null;
  readonly postId: string | null;
  readonly authorMemberId: string | null;
  readonly occurredAt: number;
}

export const messageOccurrence = Effect.fn("activity.signals.messageOccurrence")(function* (
  messageId: string,
) {
  const db = yield* PrismaService;

  const message = yield* db.teamMessageBoardPostComment.findUnique({
    where: { id: messageId },
    select: {
      postId: true,
      teamId: true,
      createdAt: true,
      author: { select: { memberId: true } },
      event: { select: { id: true, rootPostId: true } },
      streamEntry: { select: { id: true, teamId: true } },
    },
  });

  return Option.flatMap(Option.fromNullable(message), (found) => {
    const filed = Option.map(
      Option.fromNullable(found.event),
      ({ id, rootPostId }): MessagePlace => ({
        subject: { kind: "conversation", id: rootPostId },
        position: { streamKind: "conversation", streamId: rootPostId, key: id },
      }),
    );
    const unfiled = Option.map(
      Option.fromNullable(found.streamEntry),
      ({ id, teamId }): MessagePlace => ({
        subject: { kind: "chatMessage", id: messageId },
        position: { streamKind: "circleChat", streamId: teamId, key: id },
      }),
    );

    return Option.map(
      Option.orElse(filed, () => unfiled),
      (place): MessageOccurrence => ({
        place,
        messageId,
        teamId: found.teamId,
        postId: found.postId,
        authorMemberId: found.author.memberId,
        occurredAt: found.createdAt.getTime(),
      }),
    );
  });
});

interface ChatSnapshotsOptions {
  readonly teamId: string;
  readonly memberIds: ReadonlyArray<string>;
}

export const chatSnapshots = Effect.fn("activity.signals.chatSnapshots")(function* ({
  teamId,
  memberIds,
}: ChatSnapshotsOptions) {
  const db = yield* PrismaService;

  if (Array.isEmptyReadonlyArray(memberIds)) return HashMap.empty<string, ConversationSnapshot>();

  const states = yield* db.teamMemberReadState.findMany({
    where: { teamMember: { teamId, memberId: { in: [...memberIds] } } },
    select: { chatReadEntryId: true, teamMember: { select: { memberId: true } } },
  });

  return HashMap.fromIterable(
    Array.map(
      states,
      ({ chatReadEntryId, teamMember }) =>
        [
          teamMember.memberId,
          {
            readThroughKey: chatReadEntryId,
            repliedThroughKey: null,
            readAt: chatReadEntryId === null ? null : decodeUlidTime(chatReadEntryId),
            repliedAt: null,
          } satisfies ConversationSnapshot,
        ] as const,
    ),
  );
});
