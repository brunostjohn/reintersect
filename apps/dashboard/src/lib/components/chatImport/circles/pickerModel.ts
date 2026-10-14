import type { CirclesDraft } from "./circlesDraft.svelte";
import type { CirclePlacement, DraftCircle } from "./types";
import type { PickerRequest } from "./workbenchState.svelte";
import { Array, Option, Order, pipe } from "effect";
import { circleDisplayName } from "./circleDraftGroup";
import { isExistingCircle } from "./circlePrivacy";

export type ChannelMenuAction = "move" | "fold" | "unfold" | "leave" | "into" | "ownCircle";

export type CircleMenuAction =
  | "rename"
  | "merge"
  | "exclude"
  | "include"
  | "makePrivate"
  | "makePublic"
  | "remove";

export type LivePlacement = Exclude<CirclePlacement, { readonly kind: "skipped" }>;

export const SUGGESTED_TARGETS = 3;

export const SUGGESTION_MAX_CHANNELS = 25;

interface TargetFit {
  readonly circle: DraftCircle;
  readonly shared: number;
}

const FIT_ORDER = Order.mapInput(Order.reverse(Order.number), ({ shared }: TargetFit) => shared);

export const livePlacement = (draft: CirclesDraft, id: string): Option.Option<LivePlacement> =>
  pipe(
    draft.overview.placementOf(id),
    Option.flatMap((placement) =>
      placement.kind === "skipped" ? Option.none() : Option.some(placement),
    ),
    Option.filter(({ key }) =>
      Option.exists(draft.overview.circle(key), ({ included }) => included),
    ),
  );

export const channelMenuActions = (draft: CirclesDraft, id: string): readonly ChannelMenuAction[] =>
  Option.match(livePlacement(draft, id), {
    onNone: () => ["into", "ownCircle"],
    onSome: ({ kind, key }) => {
      if (kind === "fold") return ["move", "unfold", "leave"];

      return draft.canFold(id, key) ? ["move", "fold", "leave"] : ["move", "leave"];
    },
  });

export const circleMenuActions = (circle: DraftCircle, circleCount: number) => {
  const empty = circle.channels.length === 0;
  const existing = isExistingCircle(circle);
  const offered: ReadonlyArray<readonly [CircleMenuAction, boolean]> = [
    ["rename", !existing],
    ["merge", circle.included && !empty && circleCount > 1],
    [circle.included ? "exclude" : "include", !((empty && circle.included) || existing)],
    [
      circle.visibility === "public" ? "makePrivate" : "makePublic",
      !(circle.isGeneral || existing) &&
        (circle.origin === "user" || Array.isNonEmptyReadonlyArray(circle.privateSources)),
    ],
    ["remove", empty],
  ];

  return Array.filterMap(offered, ([action, shown]) => Option.liftPredicate(action, () => shown));
};

const isAt = (draft: CirclesDraft, id: string, target: LivePlacement) =>
  Option.exists(
    draft.overview.placementOf(id),
    (placement) => placement.kind === target.kind && placement.key === target.key,
  );

export const pickerTargets = (draft: CirclesDraft, request: PickerRequest) => {
  const included = Array.filter(draft.overview.circles, (circle) => circle.included);

  if (request.kind === "merge") return Array.filter(included, ({ key }) => key !== request.key);
  if (request.mode === "folds") {
    return Array.filter(included, ({ key }) =>
      Array.every(
        request.ids,
        (id) => draft.canFold(id, key) && !isAt(draft, id, { kind: "fold", key }),
      ),
    );
  }

  return Array.filter(
    included,
    ({ key }) => !Array.every(request.ids, (id) => isAt(draft, id, { kind: "circle", key })),
  );
};

export const suggestedTargets = (
  draft: CirclesDraft,
  request: PickerRequest,
  targets: readonly DraftCircle[],
) => {
  if (request.kind === "merge" || request.ids.length > SUGGESTION_MAX_CHANNELS) return [];

  return pipe(
    Array.filter(targets, ({ isGeneral }) => !isGeneral),
    Array.map(
      (circle): TargetFit => ({
        circle,
        shared: Array.reduce(
          request.ids,
          0,
          (total, id) => total + draft.sharedPeople(id, circle.key),
        ),
      }),
    ),
    Array.filter(({ shared }) => shared > 0),
    Array.sort(FIT_ORDER),
    Array.take(SUGGESTED_TARGETS),
    Array.map(({ circle }) => circle),
  );
};

export const matchingTargets = (targets: readonly DraftCircle[], query: string) => {
  const needle = query.trim().toLowerCase();

  return needle.length === 0
    ? targets
    : Array.filter(targets, (circle) => circleDisplayName(circle).toLowerCase().includes(needle));
};
