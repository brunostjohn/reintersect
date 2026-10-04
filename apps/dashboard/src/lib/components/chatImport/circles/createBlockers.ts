import type { DraftOverview } from "./draftOverview.svelte";
import type { SourceCopy } from "./sourceCopy";
import { m } from "@reintersect/copy/messages";
import { CHAT_IMPORT_FOLDS_MAX, CHAT_IMPORT_GROUPS_MAX } from "@reintersect/zero";
import { Array, Option } from "effect";

export const createBlockers = (
  { unnamed, excess }: Pick<DraftOverview, "unnamed" | "excess">,
  copy: SourceCopy,
) =>
  Array.getSomes([
    Option.liftPredicate(m.chat_import_circles_unnamed(), () => unnamed > 0),
    Option.liftPredicate(
      m.chat_import_circles_over_limit({ count: excess.circles, max: CHAT_IMPORT_GROUPS_MAX }),
      () => excess.circles > 0,
    ),
    Option.liftPredicate(
      copy.foldsOverLimit({ count: excess.folds, max: CHAT_IMPORT_FOLDS_MAX }),
      () => excess.folds > 0,
    ),
  ]);
