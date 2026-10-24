import type { TypeSafeRequestError, TypeSafeUnavailableError } from "@reintersect/effect/errors";

export type JevFailure = TypeSafeRequestError | TypeSafeUnavailableError;
