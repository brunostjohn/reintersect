import { Schema } from "effect";

export const REINTERSECT_APP_EVENT_TITLE_MAX_LENGTH = 300;
export const REINTERSECT_APP_EVENT_TEXT_MAX_LENGTH = 4000;

export const ReintersectAppEventTitleSchema = Schema.String.pipe(
  Schema.maxLength(REINTERSECT_APP_EVENT_TITLE_MAX_LENGTH),
);
export const ReintersectAppEventTextSchema = Schema.String.pipe(
  Schema.maxLength(REINTERSECT_APP_EVENT_TEXT_MAX_LENGTH),
);
