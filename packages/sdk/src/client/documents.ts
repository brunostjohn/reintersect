import type { ReintersectRenderFamily } from "@reintersect/jsx/internal";
import type { ReintersectReplyContent } from "#types";
import { ReintersectDocumentSchema } from "@reintersect/api";
import { Effect, Schema } from "effect";
import { prepareReplyDocument } from "#document";
import { ReintersectSdkInvalidInputError, reintersectSdkErrorFields } from "#errors";

const UPLOAD_FREE_CONTENT_MESSAGE =
  "This content cannot upload files or images; link to them instead.";

export interface RenderPayloadOptions {
  readonly strict?: boolean;
}

interface UploadFreeOptions extends RenderPayloadOptions {
  readonly family: ReintersectRenderFamily;
}

const invalidContent = (message: string) =>
  new ReintersectSdkInvalidInputError({ ...reintersectSdkErrorFields(message, ["content"]) });

export const prepareUploadFreeDocument = Effect.fn("ReintersectAppClient.prepareDocument")(
  function* (content: ReintersectReplyContent, options: UploadFreeOptions) {
    const document = yield* prepareReplyDocument(content, {
      family: options.family,
      ...(options.strict === undefined ? {} : { strict: options.strict }),
      upload: () => Effect.fail(invalidContent(UPLOAD_FREE_CONTENT_MESSAGE)),
    }).pipe(
      Effect.catchTag("ReintersectSdkUnreadableAssetSourceError", () =>
        Effect.fail(invalidContent(UPLOAD_FREE_CONTENT_MESSAGE)),
      ),
    );

    return yield* Schema.encode(ReintersectDocumentSchema)(document).pipe(
      Effect.catchTag("ParseError", () =>
        Effect.fail(invalidContent("The document input is invalid.")),
      ),
    );
  },
);

export const renderPayloadWith = (family: ReintersectRenderFamily) =>
  Effect.fn("ReintersectPayload.render")(
    (content: ReintersectReplyContent, options: RenderPayloadOptions = {}) =>
      prepareUploadFreeDocument(content, { ...options, family }),
  );
