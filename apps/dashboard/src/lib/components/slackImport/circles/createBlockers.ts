import type { DraftOverview } from "./draftOverview.svelte";
import { m } from "@reintersect/copy/messages";
import { SLACK_IMPORT_FOLDS_MAX, SLACK_IMPORT_GROUPS_MAX } from "@reintersect/zero";
import { Array, Option } from "effect";

export const createBlockers = ({ unnamed, excess }: Pick<DraftOverview, "unnamed" | "excess">) =>
  Array.getSomes([
    Option.liftPredicate(m.slack_import_circles_unnamed(), () => unnamed > 0),
    Option.liftPredicate(
      m.slack_import_circles_over_limit({ count: excess.circles, max: SLACK_IMPORT_GROUPS_MAX }),
      () => excess.circles > 0,
    ),
    Option.liftPredicate(
      m.slack_import_folds_over_limit({ count: excess.folds, max: SLACK_IMPORT_FOLDS_MAX }),
      () => excess.folds > 0,
    ),
  ]);
