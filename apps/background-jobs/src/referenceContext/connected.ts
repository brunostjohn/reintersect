import type { JSONContent } from "@tiptap/core";
import type { ReferenceContextLinkedRecord } from "#referenceContext/types";
import { PrismaService } from "@reintersect/database";
import {
  parseReintersectDecisionRef,
  parseReintersectMessageRef,
  parseReintersectPostRef,
} from "@reintersect/effect/schema";
import { appUrl } from "@reintersect/effect/utils";
import { getExternalReferenceAttrs } from "@reintersect/tiptap/isomorphic/contentHelpers";
import { Array, Effect, HashSet, Option, pipe } from "effect";
import { referenceLink } from "#memory/referenceLink";
import {
  CONNECT_MIRRORED_CHAT_MESSAGE_WHERE,
  CONNECT_SHARED_POST_WHERE,
} from "#services/connectedCircles";

export interface SharedConversationIdsOptions {
  readonly hostPeerId: string;
  readonly postIds: ReadonlyArray<string>;
  readonly teamId: string;
}

export const sharedConversationIds = Effect.fn("referenceContext.connected.sharedConversations")(
  function* ({ hostPeerId, postIds, teamId }: SharedConversationIdsOptions) {
    const db = yield* PrismaService;

    if (!Array.isNonEmptyReadonlyArray(postIds)) return HashSet.empty<string>();

    const shared = yield* db.teamMessageBoardPost.findMany({
      where: {
        id: { in: Array.dedupe(postIds) },
        teamId,
        ...CONNECT_SHARED_POST_WHERE,
        connectReplica: {
          is: {
            peerId: hostPeerId,
            object: {
              retractedAt: null,
              replicas: { some: { peerId: { not: hostPeerId }, state: "live" } },
            },
          },
        },
      },
      select: { id: true },
    });

    return HashSet.fromIterable(Array.map(shared, ({ id }) => id));
  },
);

const linkedConversationId = Effect.fn("referenceContext.connected.conversation")(function* (
  externalRef: string,
) {
  const db = yield* PrismaService;

  const decision = yield* Effect.transposeMapOption(
    parseReintersectDecisionRef(externalRef),
    (id) =>
      db.teamMessageBoardPostDecision.findUnique({
        where: { id, crossable: true },
        select: { postId: true },
      }),
  );

  return Option.orElse(parseReintersectPostRef(externalRef), () =>
    Option.flatMapNullable(decision, (row) => row?.postId),
  );
});

export interface ConnectedLinkedRecordOptions {
  readonly externalRef: string;
  readonly hostPeerId: string;
  readonly teamId: string;
}

export const connectedLinkedRecord = Effect.fn("referenceContext.connected.linked")(function* ({
  externalRef,
  hostPeerId,
  teamId,
}: ConnectedLinkedRecordOptions) {
  const db = yield* PrismaService;

  const message = yield* Effect.transposeMapOption(parseReintersectMessageRef(externalRef), (id) =>
    db.teamMessageBoardPostComment.findFirst({
      where: {
        id,
        teamId,
        ...CONNECT_MIRRORED_CHAT_MESSAGE_WHERE,
        OR: [{ postId: null }, { post: { is: { appStreamId: null, teamId } } }],
        connectReplica: {
          is: {
            peerId: hostPeerId,
            object: {
              retractedAt: null,
              replicas: { some: { peerId: { not: hostPeerId }, state: "live" } },
            },
          },
        },
      },
      select: { teamId: true },
    }),
  );

  if (Option.isSome(message))
    return {
      sharedWithTeamIds: [],
      teamId: message.value?.teamId ?? null,
    } satisfies ReferenceContextLinkedRecord;

  const conversationId = yield* linkedConversationId(externalRef);
  const shared = yield* sharedConversationIds({
    hostPeerId,
    postIds: Option.toArray(conversationId),
    teamId,
  });

  return {
    sharedWithTeamIds: [],
    teamId: Option.exists(conversationId, (id) => HashSet.has(shared, id)) ? teamId : null,
  } satisfies ReferenceContextLinkedRecord;
});

export interface ReferenceNodeTitleOptions {
  readonly content: JSONContent;
  readonly externalRef: string;
}

export const referenceNodeTitle = ({ content, externalRef }: ReferenceNodeTitleOptions) =>
  pipe(
    getExternalReferenceAttrs(content),
    Array.findFirst((attrs) =>
      Option.exists(
        referenceLink({ appOrigins: [appUrl], form: "block", node: attrs, url: attrs.url }),
        (link) => link.externalRef === externalRef,
      ),
    ),
    Option.flatMapNullable(({ title }) => title),
    Option.getOrNull,
  );
