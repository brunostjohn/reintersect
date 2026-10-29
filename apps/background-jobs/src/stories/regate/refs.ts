import type { StoryEvidenceRef } from "#stories/jobs/types";
import type { StoryEvidenceRefKind } from "#stories/purge/types";
import type { RegateGroup, RegateRefGroup } from "./types.ts";
import { PrismaService } from "@reintersect/database";
import { Array, Effect, HashMap, Option, Record } from "effect";
import { expandAgentChats, normalizeEvidenceRefs } from "#stories/purge/refs";
import { inRefChunks } from "./chunks.ts";
import { RegateEntity } from "./types.ts";

interface PostedRow {
  readonly id: string;
  readonly postId: string | null;
}

const refsOf = (kind: StoryEvidenceRefKind, ids: ReadonlyArray<string>) =>
  Array.map(ids, (id): StoryEvidenceRef => ({ kind, id }));

const idsByPost = (rows: ReadonlyArray<PostedRow>) =>
  Record.map(
    Array.groupBy(
      Array.filterMap(rows, ({ id, postId }) =>
        Option.map(Option.fromNullable(postId), (post) => ({ id, post })),
      ),
      ({ post }) => post,
    ),
    (entries) => Array.map(entries, ({ id }) => id),
  );

export const withEvidenceRefs = Effect.fn("stories.regate.evidenceRefs")(function* (
  groups: ReadonlyArray<RegateGroup>,
) {
  const db = yield* PrismaService;

  const postIds = Array.dedupe(
    Array.filterMap(groups, ({ entity }) =>
      RegateEntity.$is("Conversation")(entity) ? Option.some(entity.postId) : Option.none(),
    ),
  );
  const chatIds = Array.dedupe(
    Array.filterMap(groups, ({ entity }) =>
      RegateEntity.$is("AgentChat")(entity)
        ? Option.some(entity.agentConversationId)
        : Option.none(),
    ),
  );
  const posted = (ids: ReadonlyArray<string>) => ({ postId: { in: [...ids] } });
  const select = { id: true, postId: true } as const;

  const messages = yield* inRefChunks(postIds, (ids) =>
    db.teamMessageBoardPostComment.findMany({ where: posted(ids), select }),
  );
  const decisions = yield* inRefChunks(postIds, (ids) =>
    db.teamMessageBoardPostDecision.findMany({ where: posted(ids), select }),
  );
  const calls = yield* inRefChunks(postIds, (ids) =>
    db.call.findMany({ where: posted(ids), select }),
  );
  const chats = yield* Effect.forEach(chatIds, (agentConversationId) =>
    Effect.map(
      expandAgentChats([{ kind: "agentChat", id: agentConversationId }]),
      (refs) => [agentConversationId, refs] as const,
    ),
  );

  const messagesByPost = idsByPost(messages);
  const decisionsByPost = idsByPost(decisions);
  const callsByPost = idsByPost(calls);
  const chatRefs = HashMap.fromIterable(chats);
  const ofPost = (byPost: Record.ReadonlyRecord<string, ReadonlyArray<string>>, postId: string) =>
    Option.getOrElse(Record.get(byPost, postId), () => Array.empty<string>());

  const refsOfEntity = (entity: RegateEntity) =>
    RegateEntity.$match(entity, {
      Conversation: ({ postId }) => [
        ...refsOf("conversation", [postId]),
        ...refsOf("chatMessage", ofPost(messagesByPost, postId)),
        ...refsOf("decision", ofPost(decisionsByPost, postId)),
        ...refsOf("call", ofPost(callsByPost, postId)),
      ],
      Decision: ({ decisionId }) => refsOf("decision", [decisionId]),
      Call: ({ callId }) => refsOf("call", [callId]),
      AgentChat: ({ agentConversationId }) =>
        Option.getOrElse(HashMap.get(chatRefs, agentConversationId), () =>
          refsOf("agentChat", [agentConversationId]),
        ),
    });

  yield* Effect.annotateCurrentSpan({
    "stories.regate.ref_posts": postIds.length,
    "stories.regate.ref_chats": chatIds.length,
  });

  return Array.map(
    groups,
    (group): RegateRefGroup => ({
      ...group,
      refs: normalizeEvidenceRefs(refsOfEntity(group.entity)),
    }),
  );
});
