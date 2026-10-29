import type { EditorActivity, EditorWindow, SessionEditors } from "#collab/owner/types";
import type { StoryEditorsMessage } from "#collab/ownership/events";
import { Array, Duration, HashMap, Option, Order } from "effect";
import { STORY_COLLAB_EDITOR_WINDOW } from "#collab/config";

const WINDOW_MILLIS = Duration.toMillis(STORY_COLLAB_EDITOR_WINDOW);

export interface EditorsSeen extends Pick<StoryEditorsMessage, "room" | "memberId" | "blockIds"> {
  readonly now: number;
}

interface EditorsLookup {
  readonly blockId: string;
  readonly rooms: ReadonlyArray<string>;
  readonly now: number;
}

interface BlockQuery {
  readonly blockId: string;
  readonly since: number;
}

interface RoomQuery {
  readonly rooms: ReadonlyArray<string>;
  readonly since: number;
}

const memberOrder = Array.sort(Order.string);

const sortedMembers = (memberIds: ReadonlyArray<string>) => memberOrder(Array.dedupe(memberIds));

export const noteEditors = (window: EditorWindow, { room, memberId, blockIds, now }: EditorsSeen) =>
  HashMap.modifyAt(window, room, (members) =>
    Option.some(
      HashMap.modifyAt(
        Option.getOrElse(members, () => HashMap.empty<string, EditorActivity>()),
        memberId,
        (activity) =>
          Option.some({
            lastSeen: now,
            blocks: Array.reduce(
              blockIds,
              Option.match(activity, {
                onNone: () => HashMap.empty<string, number>(),
                onSome: ({ blocks }) => blocks,
              }),
              (blocks, blockId) => HashMap.set(blocks, blockId, now),
            ),
          }),
      ),
    ),
  );

export const pruneEditors = (window: EditorWindow, now: number) => {
  const since = now - WINDOW_MILLIS;

  return HashMap.filter(
    HashMap.map(window, (members) =>
      HashMap.filterMap(members, (activity) =>
        Option.liftPredicate(
          { ...activity, blocks: HashMap.filter(activity.blocks, (at) => at >= since) },
          ({ lastSeen }) => lastSeen >= since,
        ),
      ),
    ),
    (members) => !HashMap.isEmpty(members),
  );
};

const exactEditors = (window: EditorWindow, { blockId, since }: BlockQuery) =>
  Array.flatMap(Array.fromIterable(HashMap.values(window)), (members) =>
    Array.filterMap(Array.fromIterable(members), ([memberId, { blocks }]) =>
      Option.liftPredicate(memberId, () =>
        Option.exists(HashMap.get(blocks, blockId), (at) => at >= since),
      ),
    ),
  );

const roomEditors = (window: EditorWindow, { rooms, since }: RoomQuery) =>
  Array.flatMap(rooms, (room) =>
    Option.match(HashMap.get(window, room), {
      onNone: () => [],
      onSome: (members) =>
        Array.filterMap(Array.fromIterable(members), ([memberId, { lastSeen }]) =>
          Option.liftPredicate(memberId, () => lastSeen >= since),
        ),
    }),
  );

export const resolveEditors = (window: EditorWindow, { blockId, rooms, now }: EditorsLookup) => {
  const since = now - WINDOW_MILLIS;
  const exact = sortedMembers(exactEditors(window, { blockId, since }));

  if (Array.isNonEmptyReadonlyArray(exact)) {
    return Option.some<SessionEditors>({ memberIds: exact, attribution: "exact" });
  }

  return Array.match(sortedMembers(roomEditors(window, { rooms, since })), {
    onEmpty: () => Option.none<SessionEditors>(),
    onNonEmpty: (memberIds) =>
      Option.some<SessionEditors>({ memberIds, attribution: "viewWindow" }),
  });
};

const combineEditors = (previous: SessionEditors, next: SessionEditors) => {
  if (previous.attribution === next.attribution) {
    return {
      attribution: next.attribution,
      memberIds: sortedMembers([...previous.memberIds, ...next.memberIds]),
    };
  }

  return next.attribution === "exact" ? next : previous;
};

export const mergeEditors = (
  current: Option.Option<SessionEditors>,
  found: Option.Option<SessionEditors>,
) =>
  Option.match(found, {
    onNone: () => current,
    onSome: (next) =>
      Option.some(
        Option.match(current, {
          onNone: () => next,
          onSome: (previous) => combineEditors(previous, next),
        }),
      ),
  });
