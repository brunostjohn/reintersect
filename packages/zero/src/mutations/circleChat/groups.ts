import type {
  CircleMessageRow,
  PlacementFiling,
  SkippedPlacement,
  ThreadGroup,
} from "#mutations/circleChat/types";
import { TransactionService } from "@reintersect/effect/clientServices";
import { Array, Effect, HashMap, HashSet, Option, Order, pipe } from "effect";
import { builder } from "#builder";

const byCreatedAt = Order.mapInput(Order.number, (message: CircleMessageRow) => message.createdAt);

const isPinned = (message: CircleMessageRow) =>
  message.filing === "explicit" || message.filing === "corrected";

export const groupMessages = (group: ThreadGroup) => [group.root, ...group.children];

export const circleMessages = (teamId: string) =>
  builder.teamMessageBoardPostComment
    .where("uploadStaged", "=", false)
    .where(({ or, cmp, exists }) =>
      or(
        cmp("teamId", "=", teamId),
        exists("post", (post) => post.where("teamId", "=", teamId)),
      ),
    );

interface SelectPlacementGroupsOptions {
  readonly teamId: string;
  readonly messageIds: ReadonlyArray<string>;
  readonly toPostId: string | null;
  readonly filing: PlacementFiling;
}

export const selectPlacementGroups = Effect.fn("circleChat.selectPlacementGroups.client")(
  function* ({ teamId, messageIds, toPostId, filing }: SelectPlacementGroupsOptions) {
    const tx = yield* TransactionService;

    const requested = yield* tx.run(circleMessages(teamId).where("id", "IN", [...messageIds]));
    const requestedIds = HashSet.fromIterable(Array.map(requested, ({ id }) => id));
    const roots = pipe(
      requested,
      Array.filter((message) =>
        Option.fromNullable(message.repliesToId).pipe(
          Option.match({
            onNone: () => true,
            onSome: (parentId) => !HashSet.has(requestedIds, parentId),
          }),
        ),
      ),
      Array.sort(byCreatedAt),
    );
    const children = yield* tx.run(
      circleMessages(teamId).where(
        "repliesToId",
        "IN",
        Array.map(roots, ({ id }) => id),
      ),
    );
    const parents = yield* tx.run(
      circleMessages(teamId).where(
        "id",
        "IN",
        Array.filterMap(roots, (root) => Option.fromNullable(root.repliesToId)),
      ),
    );
    const parentPostIds = HashMap.fromIterable(
      Array.map(parents, (parent) => [parent.id, parent.postId ?? null] as const),
    );

    const groups = Array.map(
      roots,
      (root): ThreadGroup => ({
        root,
        children: pipe(
          children,
          Array.filter((child) => child.repliesToId === root.id),
          Array.sort(byCreatedAt),
        ),
        detach: Option.fromNullable(root.repliesToId).pipe(
          Option.map((parentId) => Option.getOrNull(HashMap.get(parentPostIds, parentId))),
          Option.exists((parentPostId) => parentPostId !== toPostId),
        ),
      }),
    );

    if (filing !== "machine") return { groups, skipped: Array.empty<SkippedPlacement>() };

    const [movable, pinned] = Array.partition(groups, (group) =>
      Array.some(groupMessages(group), isPinned),
    );
    const skipped = Array.flatMap(pinned, (group) => {
      const members = groupMessages(group);
      const reason = Array.some(members, (message) => message.filing === "corrected")
        ? "corrected"
        : "explicit";

      return pipe(
        members,
        Array.filter((message) => HashSet.has(requestedIds, message.id)),
        Array.map((message): SkippedPlacement => ({ messageId: message.id, reason })),
      );
    });

    return { groups: movable, skipped };
  },
);
