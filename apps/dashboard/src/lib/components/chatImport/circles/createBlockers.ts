import type { DraftOverview } from "./draftOverview.svelte";
import type { SourceCopy } from "./sourceCopy";
import { m } from "@reintersect/copy/messages";
import { CHAT_IMPORT_FOLDS_MAX, CHAT_IMPORT_GROUPS_MAX } from "@reintersect/zero";
import { Array, Option } from "effect";
import { circleDisplayName } from "./circleDraftGroup";

export const createBlockers = (
  {
    unnamed,
    excess,
    privateIntoPublic = [],
  }: Pick<DraftOverview, "unnamed" | "excess"> & Partial<Pick<DraftOverview, "privateIntoPublic">>,
  copy: SourceCopy,
) =>
  Array.getSomes([
    Option.liftPredicate(m.chat_import_circles_unnamed(), () => unnamed > 0),
    Option.map(Array.head(privateIntoPublic), (circle) =>
      m.chat_import_circles_private_into_public({
        circle: circleDisplayName(circle),
        count: circle.privateSources.length,
      }),
    ),
    Option.liftPredicate(
      m.chat_import_circles_over_limit({ count: excess.circles, max: CHAT_IMPORT_GROUPS_MAX }),
      () => excess.circles > 0,
    ),
    Option.liftPredicate(
      copy.foldsOverLimit({ count: excess.folds, max: CHAT_IMPORT_FOLDS_MAX }),
      () => excess.folds > 0,
    ),
  ]);
