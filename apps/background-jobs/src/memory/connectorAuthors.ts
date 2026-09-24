import type { ConnectorAuthor, ConnectorProvider } from "@reintersect/effect/schema";
import { PrismaService } from "@reintersect/database";
import { integrationProviderOfTarget } from "@reintersect/effect/schema";
import { Array, Effect, HashMap, Match, Option, pipe } from "effect";

const UNNAMED_CONNECTOR_AUTHOR = "Someone";

export const connectorAuthorKey = (provider: ConnectorProvider, author: ConnectorAuthor) =>
  Option.fromNullable(
    Match.value(provider).pipe(
      Match.when("github", () => author.login),
      Match.when("granola", () => author.email?.toLowerCase()),
      Match.when("linear", () => author.email),
      Match.exhaustive,
    ),
  );

export const connectorAuthorName = (author: ConnectorAuthor) =>
  author.name ?? author.login ?? author.email ?? UNNAMED_CONNECTOR_AUTHOR;

interface AuthorKeyLookupOptions {
  readonly keys: ReadonlyArray<string>;
  readonly organizationId: string;
}

interface ConnectionAuthorMembersOptions extends AuthorKeyLookupOptions {
  readonly provider: "github" | "linear";
}

const connectionAuthorMembers = Effect.fn("memory.connectorAuthors.connections")(function* ({
  keys,
  organizationId,
  provider,
}: ConnectionAuthorMembersOptions) {
  const db = yield* PrismaService;

  const connections = yield* db.integrationConnection.findMany({
    where: {
      provider: integrationProviderOfTarget(provider),
      member: { organizationId, deactivated: false },
      ...Match.value(provider).pipe(
        Match.when("github", () => ({ githubProviderSpecifics: { login: { in: [...keys] } } })),
        Match.when("linear", () => ({ linearProviderSpecifics: { email: { in: [...keys] } } })),
        Match.exhaustive,
      ),
    },
    select: {
      memberId: true,
      githubProviderSpecifics: { select: { login: true } },
      linearProviderSpecifics: { select: { email: true } },
    },
  });

  return HashMap.fromIterable(
    Array.filterMap(connections, (row) =>
      Option.map(
        Option.fromNullable(
          Match.value(provider).pipe(
            Match.when("github", () => row.githubProviderSpecifics?.login ?? null),
            Match.when("linear", () => row.linearProviderSpecifics?.email ?? null),
            Match.exhaustive,
          ),
        ),
        (key) => [key, row.memberId] as const,
      ),
    ),
  );
});

const emailAuthorMembers = Effect.fn("memory.connectorAuthors.emails")(function* ({
  keys,
  organizationId,
}: AuthorKeyLookupOptions) {
  const db = yield* PrismaService;

  const addresses = Array.map(keys, (email) => ({
    user: { email: { equals: email, mode: "insensitive" as const } },
  }));
  const members = yield* db.member.findMany({
    where: { organizationId, deactivated: false, OR: [...addresses] },
    select: { id: true, user: { select: { email: true } } },
  });

  return HashMap.fromIterable(
    Array.map(members, (row) => [row.user.email.toLowerCase(), row.id] as const),
  );
});

export interface ConnectorAuthorMembersOptions {
  readonly authors: ReadonlyArray<ConnectorAuthor>;
  readonly organizationId: string;
  readonly provider: ConnectorProvider;
}

export const connectorAuthorMembers = Effect.fn("memory.connectorAuthors")(function* ({
  authors,
  organizationId,
  provider,
}: ConnectorAuthorMembersOptions) {
  const keys = pipe(
    authors,
    Array.filterMap((author) => connectorAuthorKey(provider, author)),
    Array.dedupe,
  );

  if (Array.isEmptyReadonlyArray(keys)) return HashMap.empty<string, string>();

  return yield* Match.value(provider).pipe(
    Match.when("granola", () => emailAuthorMembers({ keys, organizationId })),
    Match.whenOr("github", "linear", (connectionProvider) =>
      connectionAuthorMembers({ keys, organizationId, provider: connectionProvider }),
    ),
    Match.exhaustive,
  );
});
