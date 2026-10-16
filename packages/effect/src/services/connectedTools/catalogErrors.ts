import type { PrismaConnectionError } from "@reintersect/database";
import type { MeilisearchError } from "#errors/index";
import { Array, Effect, Predicate, Record, Schema } from "effect";

export class ConnectorCatalogFetchError extends Schema.TaggedError<ConnectorCatalogFetchError>()(
  "ConnectorCatalogFetchError",
  {
    operation: Schema.String,
    status: Schema.optional(Schema.Number),
    message: Schema.String,
  },
) {}

export const CatalogDependency = Schema.Literal("search-index", "connections", "connectors");

export type CatalogDependency = typeof CatalogDependency.Type;

export class ConnectedToolCatalogUnavailableError extends Schema.TaggedError<ConnectedToolCatalogUnavailableError>()(
  "ConnectedToolCatalogUnavailableError",
  { dependency: CatalogDependency, message: Schema.String },
) {}

type CatalogDependencyError = ConnectorCatalogFetchError | MeilisearchError | PrismaConnectionError;

const DEPENDENCY_BY_TAG: Record.ReadonlyRecord<CatalogDependencyError["_tag"], CatalogDependency> =
  {
    MeilisearchError: "search-index",
    ConnectorCatalogFetchError: "connections",
    PrismaConnectionError: "connectors",
  };

const UNAVAILABLE_MESSAGES: Record.ReadonlyRecord<CatalogDependency, string> = {
  "search-index": "Couldn't search the connected tools. Try again in a moment.",
  connections: "Couldn't check which apps are connected. Try again in a moment.",
  connectors: "Couldn't load the workspace's MCP connectors. Try again in a moment.",
};

const isDependencyError = (error: unknown): error is CatalogDependencyError =>
  Predicate.hasProperty(error, "_tag") &&
  Predicate.isString(error._tag) &&
  Array.contains(Record.keys(DEPENDENCY_BY_TAG), error._tag);

export const failWhenCatalogUnavailable = <A, E, R>(
  effect: Effect.Effect<A, E | CatalogDependencyError, R>,
) =>
  Effect.catchIf(effect, isDependencyError, (error) => {
    const dependency = DEPENDENCY_BY_TAG[error._tag];

    return Effect.logWarning("A connected tools catalog dependency is unavailable", {
      dependency,
      cause: error,
    }).pipe(
      Effect.zipRight(
        Effect.fail(
          new ConnectedToolCatalogUnavailableError({
            dependency,
            message: UNAVAILABLE_MESSAGES[dependency],
          }),
        ),
      ),
    );
  });
