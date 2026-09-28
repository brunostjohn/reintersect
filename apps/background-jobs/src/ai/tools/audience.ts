import type { Option } from "effect";
import type { ReintersectSearchSubject } from "#services/reintersectSearch/types";
import { Context, Data, Effect } from "effect";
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
