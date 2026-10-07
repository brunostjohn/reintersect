import type { CirclesDraft } from "./circlesDraft.svelte";
import type { DropTarget } from "./types";
import type { NavEntry } from "./workbenchView";
import { Match, Option } from "effect";

export const dropTargetOf = (entry: NavEntry) =>
  Match.value(entry).pipe(
    Match.when({ kind: "circle" }, ({ circle }) =>
      Option.some<DropTarget>({ kind: "circle", key: circle.key }),
    ),
    Match.when({ kind: "review" }, () => Option.none<DropTarget>()),
    Match.when({ kind: "threads" }, () => Option.none<DropTarget>()),
    Match.orElse(({ kind }) => Option.some<DropTarget>({ kind })),
  );

export const dropKey = (target: DropTarget) =>
  target.kind === "circle" ? `circle:${target.key}` : target.kind;

export const acceptsDrop = (draft: CirclesDraft, target: DropTarget, ids: readonly string[]) =>
  Match.value(target).pipe(
    Match.when({ kind: "circle" }, ({ key }) => draft.canPlaceInto(ids, key)),
    Match.when({ kind: "conversations" }, () => draft.canFoldInPlace(ids)),
    Match.when({ kind: "staying" }, () => draft.canLeave(ids)),
    Match.exhaustive,
  );
