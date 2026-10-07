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

export const LINEAR_RECONNECT_MESSAGE = "The Linear connection needs to be reconnected in Settings";

export type LinearEntityRoot = "issue" | "project" | "cycle";

export const LINEAR_ENTITY_SUBJECTS = {
  issue: "Issue",
  project: "Project",
  cycle: "Cycle",
} as const satisfies Record<LinearEntityRoot, string>;

export const isLinearEntityNotFound = (
  errors: typeof LinearGraphQLErrors.Type,
  root: LinearEntityRoot,
) =>
  errors.length > 0 &&
  Array.every(
    errors,
    (error) =>
      error.extensions?.code === "ENTITY_NOT_FOUND" &&
      error.extensions.type !== "authentication error" &&
      error.extensions.type !== "forbidden" &&
      error.path?.length === 1 &&
      error.path[0] === root,
  );

export const linearGraphQLFailure = (
  errors: typeof LinearGraphQLErrors.Type,
  root: LinearEntityRoot = "issue",
) => {
  if (Array.some(errors, (error) => error.extensions?.type === "authentication error")) {
    return new ExternalReferenceDisconnected({ message: LINEAR_RECONNECT_MESSAGE });
  }
  if (Array.some(errors, (error) => error.extensions?.type === "forbidden")) {
    return new ExternalReferenceNotFound({
      message: `${LINEAR_ENTITY_SUBJECTS[root]} was not found or is inaccessible`,
    });
  }

  return new ExternalReferenceUnavailable({ message: "Linear could not complete this request" });
};
