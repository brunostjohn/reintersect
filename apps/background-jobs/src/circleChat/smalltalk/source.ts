import type { MemoryMessageIdentity } from "@reintersect/agent-memory";
import type { CircleScope } from "#circleChat/types";
import type { SmalltalkMessage } from "./load.ts";
import { PrismaService } from "@reintersect/database";
import { Array, Effect, Option } from "effect";
import { buildRawChatMemorySource } from "#memory/rawChatSource";
import { UNNAMED_WORKSPACE } from "#memory/scopes";

export interface BuildSmalltalkMemorySourceOptions {
  readonly circle: CircleScope;
  readonly messages: ReadonlyArray<SmalltalkMessage>;
  readonly currentDate: string;
}

export const buildSmalltalkMemorySource = Effect.fn("circleChat.smalltalk.source")(function* ({
  circle,
  messages,
  currentDate,
}: BuildSmalltalkMemorySourceOptions) {
  const db = yield* PrismaService;

  const team = yield* db.team.findUniqueOrThrow({
    where: { id: circle.teamId },
    select: { name: true, org: { select: { name: true } } },
  });
  const built = yield* buildRawChatMemorySource({
    circle: {
      teamId: circle.teamId,
      name: team.name,
      workspaceName: team.org.name || UNNAMED_WORKSPACE,
    },
    currentDate,
    organizationId: circle.organizationId,
    privateSource: true,
    circleScopeOnly: true,
    messages,
    identityFor: ({ handle, messageId, authorMemberId }): MemoryMessageIdentity => ({
      handle,
      kind: "reply",
      authorMemberId,
      postId: null,
      replyId: messageId,
    }),
  });
  const included = Array.filter(messages, ({ id }) => Array.contains(built.messageIds, id));

  return {
    source: built.source,
    truncated: built.truncated,
    throughEntryId: Option.map(Array.last(included), ({ entryId }) => entryId),
  };
});
