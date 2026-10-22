import { IntegrationBlockRenderInvalidError } from "@reintersect/effect/services/appBlockErrors";
import { IntegrationBlockUi } from "@reintersect/effect/services/appBlockUi";
import {
  BLOCK_UI_LIMITS,
  blockUiText,
  collectActionRefs,
  validateBlockUiDocument,
} from "@reintersect/tiptap/isomorphic/blockUi";
import { Effect, Layer } from "effect";

export const IntegrationBlockUiLive = Layer.succeed(IntegrationBlockUi, {
  validate: (json, { stored }) =>
    validateBlockUiDocument(json, { stored }).pipe(
      Effect.mapError(
        ({ reason, path, message }) =>
          new IntegrationBlockRenderInvalidError({ reason, path, message }),
      ),
    ),
  actionRefs: collectActionRefs,
  text: (tree) => blockUiText(tree),
  actionArgsMaxBytes: BLOCK_UI_LIMITS.actionArgsBytes,
});
