import { Array, Schema } from "effect";
import {
  ExternalReferenceDisconnected,
  ExternalReferenceNotFound,
  ExternalReferenceUnavailable,
} from "#schema/externalReferences/index";

export const LinearGraphQLErrors = Schema.Array(
  Schema.Struct({
    path: Schema.optional(
      Schema.Array(Schema.Union(Schema.String.pipe(Schema.maxLength(128)), Schema.Int)).pipe(
        Schema.maxItems(16),
      ),
    ),
    extensions: Schema.optional(
      Schema.NullOr(
        Schema.Struct({
          type: Schema.optional(Schema.String.pipe(Schema.maxLength(128))),
          code: Schema.optional(Schema.String.pipe(Schema.maxLength(128))),
        }),
      ),
    ),
  }),
);

export const isLinearIssueNotFound = (errors: typeof LinearGraphQLErrors.Type) =>
  errors.length > 0 &&
  Array.every(
    errors,
    (error) =>
      error.extensions?.code === "ENTITY_NOT_FOUND" &&
      error.extensions.type !== "authentication error" &&
      error.extensions.type !== "forbidden" &&
      error.path?.length === 1 &&
      error.path[0] === "issue",
  );

export const linearGraphQLFailure = (errors: typeof LinearGraphQLErrors.Type) => {
  if (Array.some(errors, (error) => error.extensions?.type === "authentication error")) {
    return new ExternalReferenceDisconnected({
      message: "Linear access is unavailable; reconnect the workspace",
    });
  }
  if (Array.some(errors, (error) => error.extensions?.type === "forbidden")) {
    return new ExternalReferenceNotFound({
      message: "Issue was not found or is inaccessible",
    });
  }

  return new ExternalReferenceUnavailable({ message: "Linear could not complete this request" });
};
