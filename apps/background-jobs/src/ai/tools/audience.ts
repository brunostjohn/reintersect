import type { MemoryScopeCircle } from "@reintersect/agent-memory";
import type { Prisma } from "@reintersect/database";
import type { ReintersectSearchSubject } from "#services/reintersectSearch/types";
import { Array, Context, Data, Effect, Option } from "effect";
import { AgentConversationContext } from "#ai/tools/conversationContext";
import { PUBLISHED_DM } from "#lib/publishedMessages";
import { activeCircleWhere } from "#services/reintersectSearch/access";

export type Audience = Data.TaggedEnum<{
  Caller: Record<never, never>;
  Circle: {
    readonly circleId: string;
    readonly allowedCircleIds: ReadonlyArray<string>;
    readonly sourcePostId: string;
    readonly sourceReplyId: Option.Option<string>;
    readonly publicMemoryScopes?: ReadonlyArray<MemoryScopeCircle>;
  };
  Pair: {
    readonly memberIds: readonly [string, string];
    readonly allowedCircleIds: ReadonlyArray<string>;
    readonly sourceMessageId: string;
  };
}>;

export const Audience = Data.taggedEnum<Audience>();

export type PairAudience = Data.TaggedEnum.Value<Audience, "Pair">;

export class ToolAudience extends Context.Reference<ToolAudience>()(
  "@reintersect/background-jobs/ai/tools/ToolAudience",
  {
    defaultValue: (): Audience => Audience.Caller(),
  },
) {}

export interface ChatReaderSet {
  readonly conversationId: string;
  readonly organizationId: string;
  readonly memberIds: ReadonlyArray<string>;
  readonly circleIds: ReadonlyArray<string>;
}

export class ChatReaders extends Context.Reference<ChatReaders>()(
  "@reintersect/background-jobs/ai/tools/ChatReaders",
  {
    defaultValue: () => Option.none<ChatReaderSet>(),
  },
) {}

export const chatReadersFor = (audience: Audience) =>
  Effect.map(ChatReaders, (readers) =>
    Option.filter(readers, () => Audience.$is("Caller")(audience)),
  );

export const callerChatReaders = Effect.flatMap(ToolAudience, chatReadersFor);

export const sharedRepliesOnly = Effect.map(
  Effect.all([ToolAudience, Effect.serviceOption(AgentConversationContext)]),
  ([audience, conversation]) =>
    Audience.$is("Circle")(audience) &&
    Option.exists(conversation, ({ memory }) => memory.connectedCircle),
);

const activeMemberOf = (orgId: string, memberId: string) =>
  ({
    teamMembers: {
      some: {
        disabled: false,
        memberId,
        member: { deactivated: false, organizationId: orgId },
      },
    },
  }) satisfies Prisma.TeamWhereInput;

export const pairMessageWhere = ({ memberIds: [left, right] }: Pick<PairAudience, "memberIds">) =>
  ({
    ...PUBLISHED_DM,
    OR: [
      { fromMemberId: left, toMemberId: right },
      { fromMemberId: right, toMemberId: left },
    ],
  }) satisfies Prisma.MemberChatMessageWhereInput;

export const readableCircleWhere = (subject: ReintersectSearchSubject) =>
  Effect.map(Effect.all([ToolAudience, ChatReaders]), ([audience, readers]) =>
    Audience.$match(audience, {
      Caller: () =>
        Option.match(readers, {
          onNone: () => activeCircleWhere(subject),
          onSome: ({ circleIds }) => ({
            ...activeCircleWhere(subject),
            AND: [{ id: { in: [...circleIds] } }],
          }),
        }),
      Circle: ({ allowedCircleIds }) => ({
        ...activeCircleWhere(subject),
        AND: [{ id: { in: [...allowedCircleIds] } }],
      }),
      Pair: ({ allowedCircleIds, memberIds }) => ({
        ...activeCircleWhere(subject),
        AND: [
          { id: { in: [...allowedCircleIds] } },
          ...Array.map(memberIds, (memberId) => activeMemberOf(subject.orgId, memberId)),
        ],
      }),
    }),
  );
