import { createId } from "@paralleldrive/cuid2";
import { PrismaService } from "@reintersect/database";
import { Array, Effect, HashSet, Option, pipe } from "effect";
import { dbFailure } from "#apps/registry/access";

const SLUG_MAX_LENGTH = 24;

const FALLBACK_SLUG = "mcp";

const slugBaseOf = (name: string) =>
  pipe(
    name.toLowerCase().split(/[^a-z0-9]+/),
    Array.filter((part) => part.length > 0),
    Array.join("-"),
    (slug) => slug.slice(0, SLUG_MAX_LENGTH).replace(/-+$/, ""),
    (slug) => (slug.length > 0 ? slug : FALLBACK_SLUG),
  );

interface AvailableConnectorSlugOptions {
  readonly organizationId: string;
  readonly name: string;
}

export const availableConnectorSlug = Effect.fn("mcpConnectors.availableSlug")(function* ({
  organizationId,
  name,
}: AvailableConnectorSlugOptions) {
  const db = yield* PrismaService;

  const base = slugBaseOf(name);
  const taken = yield* db.mcpConnector
    .findMany({ where: { organizationId, slug: { startsWith: base } }, select: { slug: true } })
    .pipe(
      Effect.mapError(dbFailure("Failed to check MCP server slugs")),
      Effect.map((rows) => HashSet.fromIterable(Array.map(rows, ({ slug }) => slug))),
    );

  return pipe(
    Array.makeBy(taken.pipe(HashSet.size) + 1, (index) =>
      index === 0 ? base : `${base}-${index + 1}`,
    ),
    Array.findFirst((candidate) => !HashSet.has(taken, candidate)),
    Option.getOrElse(() => `${base}-${createId().slice(0, 6)}`),
  );
});
