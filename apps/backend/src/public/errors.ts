import {
  makeReintersectApiErrorPath,
  ReintersectApiInternalServerError,
  ReintersectApiInvalidCursorError,
  ReintersectApiInvalidDocumentError,
} from "@reintersect/api/errors";

export const reintersectApiErrorFields = (
  message: string,
  path: ReadonlyArray<string | number> = [],
) => ({ message, path: makeReintersectApiErrorPath(path) });

export const internalError = (message = "The request could not be completed.") =>
  new ReintersectApiInternalServerError(reintersectApiErrorFields(message));

export const invalidDocument = (
  path: ReadonlyArray<string | number>,
  reason: "empty" | "invalid-structure" | "invalid-attributes" | "unsupported",
) =>
  new ReintersectApiInvalidDocumentError({
    ...reintersectApiErrorFields("The document is invalid.", path),
    reason,
  });

export const invalidCursor = (cursor: string) =>
  new ReintersectApiInvalidCursorError({
    ...reintersectApiErrorFields("The cursor is invalid for this collection.", ["cursor"]),
    cursor,
  });
