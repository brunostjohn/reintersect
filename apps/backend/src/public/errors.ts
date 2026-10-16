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

interface InvalidDocumentOptions {
  readonly path: ReadonlyArray<string | number>;
  readonly reason: typeof ReintersectApiInvalidDocumentError.fields.reason.Type;
  readonly message?: string;
}

export const invalidDocument = ({
  path,
  reason,
  message = "The document is invalid.",
}: InvalidDocumentOptions) =>
  new ReintersectApiInvalidDocumentError({ ...reintersectApiErrorFields(message, path), reason });

export const invalidCursor = (cursor: string) =>
  new ReintersectApiInvalidCursorError({
    ...reintersectApiErrorFields("The cursor is invalid for this collection.", ["cursor"]),
    cursor,
  });
