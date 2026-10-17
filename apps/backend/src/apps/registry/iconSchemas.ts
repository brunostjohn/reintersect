import { REINTERSECT_APP_ICON_MAX_BYTES } from "@reintersect/api/apps";
import { Schema } from "effect";
import { AppIdSchema } from "./schemas";

export const AppIconImageSchema = Schema.Struct({
  contentType: Schema.String.pipe(Schema.maxLength(64)),
  bytes: Schema.Uint8ArrayFromBase64.pipe(
    Schema.filter(
      (bytes) => bytes.byteLength > 0 && bytes.byteLength <= REINTERSECT_APP_ICON_MAX_BYTES,
      { message: () => `Icons are limited to ${REINTERSECT_APP_ICON_MAX_BYTES} bytes.` },
    ),
  ),
});

export const SetAppIconPayload = Schema.Struct({
  appId: AppIdSchema,
  icon: Schema.NullOr(AppIconImageSchema),
});

export const AppIconSchema = Schema.Struct({ iconAssetId: Schema.NullOr(Schema.String) });
