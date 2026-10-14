import type { DraftModel } from "./draftModel.svelte";
import type { CircleDraftGroup, CircleVisibility } from "./types";
import { Array, Option, pipe } from "effect";
import { circleAt, foldAt } from "./circleDraftGroup";
import { isExistingCircle, NO_WIDENED, privateIdsIn } from "./circlePrivacy";

export const circlePrivateIds = (model: DraftModel, key: string) =>
  privateIdsIn([...model.channelsAt(circleAt(key)), ...model.channelsAt(foldAt(key))]);

const madePublic = (model: DraftModel, group: CircleDraftGroup) =>
  Option.liftPredicate(
    { ...group, visibility: "public" as const },
    () =>
      group.origin === "user" &&
      group.visibility === "private" &&
      Array.every(circlePrivateIds(model, group.key), (id) => group.widened.has(id)),
  );

const madePrivate = (model: DraftModel, group: CircleDraftGroup) =>
  group.origin === "user"
    ? Option.liftPredicate(
        { ...group, visibility: "private" as const, widened: NO_WIDENED },
        () => group.visibility === "public",
      )
    : Option.liftPredicate({ ...group, widened: NO_WIDENED }, () =>
        Array.some(circlePrivateIds(model, group.key), (id) => group.widened.has(id)),
      );

interface VisibilityChangeOptions {
  readonly model: DraftModel;
  readonly key: string;
  readonly visibility: CircleVisibility;
}

export const visibilityChange = ({ model, key, visibility }: VisibilityChangeOptions) =>
  pipe(
    model.circle(key),
    Option.filter((group) => !(group.isGeneral || isExistingCircle(group))),
    Option.flatMap((group) =>
      visibility === "public" ? madePublic(model, group) : madePrivate(model, group),
    ),
  );

export const widenedCircle = (model: DraftModel, key: string) =>
  pipe(
    model.circle(key),
    Option.filter((group) => !isExistingCircle(group)),
    Option.flatMap((group) => {
      const sources = circlePrivateIds(model, key);

      return Option.liftPredicate(
        { ...group, visibility: "public" as const, widened: new Set(sources) },
        () =>
          Array.some(sources, (id) => !group.widened.has(id)) ||
          (group.origin === "user" && group.visibility === "private"),
      );
    }),
  );
