import type { ReintersectSearchSubject } from "#services/reintersectSearch/types";
import { Context, Data, Effect, Option } from "effect";
import { AgentConversationContext } from "#ai/tools/conversationContext";
import { activeCircleWhere } from "#services/reintersectSearch/access";

export type Audience = Data.TaggedEnum<{
  Caller: Record<never, never>;
  Circle: {
    readonly circleId: string;
    readonly allowedCircleIds: ReadonlyArray<string>;
    readonly sourcePostId: string;
    readonly sourceReplyId: Option.Option<string>;
  };
}>;

export const Audience = Data.taggedEnum<Audience>();

export class ToolAudience extends Context.Reference<ToolAudience>()(
  "@reintersect/background-jobs/ai/tools/ToolAudience",
  {
    defaultValue: (): Audience => Audience.Caller(),
  },
) {}

export const sharedRepliesOnly = Effect.map(
  Effect.all([ToolAudience, Effect.serviceOption(AgentConversationContext)]),
  ([audience, conversation]) =>
    Audience.$is("Circle")(audience) &&
    Option.exists(conversation, ({ memory }) => memory.connectedCircle),
);

export const readableCircleWhere = (subject: ReintersectSearchSubject) =>
  Effect.map(
    ToolAudience,
    Audience.$match({
      Caller: () => activeCircleWhere(subject),
      Circle: ({ allowedCircleIds }) => ({
        ...activeCircleWhere(subject),
        AND: [{ id: { in: [...allowedCircleIds] } }],
      }),
    }),
  );
