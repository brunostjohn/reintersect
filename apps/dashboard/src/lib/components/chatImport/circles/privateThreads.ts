import type {
  CircleDraftChannel,
  CircleDraftGroupSource,
  CirclesDraftSource,
  ThreadCircle,
} from "./types";
import { createId } from "@paralleldrive/cuid2";
import { m } from "@reintersect/copy/messages";
import { isPrivateThreadKind } from "@reintersect/zero/chatImport/privacy";
import { Array, HashSet, Option, pipe } from "effect";
import { CIRCLE_NAME_MAX_LENGTH, DEFAULT_CIRCLE_EMOJI } from "./circleDraftGroup";

export const isPrivateThread = ({ kind }: Pick<CircleDraftChannel, "kind">) =>
  isPrivateThreadKind(kind);

export const splitThreads = (channels: readonly CircleDraftChannel[]) => {
  const [rest, threads] = Array.partition(channels, isPrivateThread);

  return { channels: rest, threads };
};

export const threadCircleFor = (thread: Pick<CircleDraftChannel, "name">): ThreadCircle => ({
  key: createId(),
  name: thread.name.trim().slice(0, CIRCLE_NAME_MAX_LENGTH) || m.chat_import_untitled_circle(),
  emoji: DEFAULT_CIRCLE_EMOJI,
});

const groupOf = (groups: readonly CircleDraftGroupSource[], thread: CircleDraftChannel) =>
  pipe(
    Option.fromNullable(thread.groupId),
    Option.flatMap((groupId) => Array.findFirst(groups, ({ id }) => id === groupId)),
  );

export const proposedThreadCircles = ({ groups, channels }: CirclesDraftSource) => {
  const placed = Array.filterMap(splitThreads(channels).threads, (thread) =>
    Option.map(
      groupOf(groups, thread),
      ({ id, name, emoji }) =>
        [thread.id, { key: id, name, emoji } satisfies ThreadCircle] as const,
    ),
  );

  return {
    threadCircles: new Map(placed),
    threadGroupIds: HashSet.fromIterable(Array.map(placed, ([, { key }]) => key)),
  };
};
