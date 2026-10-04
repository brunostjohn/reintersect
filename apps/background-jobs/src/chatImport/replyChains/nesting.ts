import { Array, HashMap, Option } from "effect";

export interface NestableReply {
  readonly sourceMessageId: string;
  readonly threadParent: Option.Option<string>;
  readonly replyTo: Option.Option<string>;
}

export const nestOneLevel = (replies: ReadonlyArray<NestableReply>) =>
  Array.reduce(
    replies,
    {
      seen: HashMap.empty<string, Option.Option<string>>(),
      parents: Array.empty<Option.Option<string>>(),
    },
    ({ seen, parents }, reply) => {
      const parent = Option.orElse(reply.threadParent, () =>
        Option.flatMap(reply.replyTo, (target) =>
          Option.map(HashMap.get(seen, target), (targetParent) =>
            Option.getOrElse(targetParent, () => target),
          ),
        ),
      );

      return {
        seen: HashMap.set(seen, reply.sourceMessageId, parent),
        parents: Array.append(parents, parent),
      };
    },
  ).parents;
