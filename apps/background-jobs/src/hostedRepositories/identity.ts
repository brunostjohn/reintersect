import type { HostedCommitIdentity } from "./types";
import { PrismaService } from "@reintersect/database";
import { CurrentUser } from "@reintersect/effect/services";
import { Array, Effect, Option, Ref, Schema } from "effect";
import { CodingConversationContext } from "#ai/tools/coding/context";
import { HOSTED_AGENT_IDENTITY } from "./constants";

const GITHUB_ACCOUNT_ID = /^\d+$/u;
const GITHUB_LOGIN = /^[a-z\d](?:[a-z\d-]*[a-z\d])?$/iu;

const GitIdentity = Schema.Struct({
  name: Schema.String.pipe(Schema.minLength(1), Schema.pattern(/^[^<>\p{Cc}\p{Zl}\p{Zp}]+$/u)),
  email: Schema.String.pipe(
    Schema.pattern(/^[^\s<>\p{Cc}\p{Zl}\p{Zp}]+@[^\s<>\p{Cc}\p{Zl}\p{Zp}]+$/u),
  ),
});

interface GithubConnection {
  readonly accountExternalId: string | null;
  readonly accountLabel: string | null;
}

interface AuthorSource {
  readonly user: { readonly name: string; readonly email: string };
  readonly integrationConnections: ReadonlyArray<GithubConnection>;
}

const githubNoreply = (connection: GithubConnection) =>
  Option.all({
    id: Option.fromNullable(connection.accountExternalId).pipe(
      Option.filter((value) => GITHUB_ACCOUNT_ID.test(value)),
    ),
    login: Option.fromNullable(connection.accountLabel).pipe(
      Option.filter((value) => GITHUB_LOGIN.test(value)),
    ),
  }).pipe(
    Option.map(({ id, login }) => ({
      name: login,
      email: `${id}+${login}@users.noreply.github.com`,
    })),
  );

const authorOf = ({ user, integrationConnections }: AuthorSource) =>
  Array.head(integrationConnections).pipe(
    Option.flatMap(githubNoreply),
    Option.getOrElse(() => ({ name: user.name.trim(), email: user.email.trim() })),
    Schema.decodeUnknownOption(GitIdentity),
  );

export const hostedCommitAuthor = Effect.gen(function* () {
  const db = yield* PrismaService;
  const { memberId, orgId } = yield* CurrentUser;
  const context = yield* CodingConversationContext;

  const initiator =
    context.attributionMemberId === undefined
      ? undefined
      : yield* Ref.get(context.attributionMemberId);
  const member = yield* db.member.findFirst({
    where: { id: initiator ?? memberId, organizationId: orgId, deactivated: false },
    select: {
      user: { select: { name: true, email: true } },
      integrationConnections: {
        where: { provider: "Github", githubProviderSpecifics: { revokedAt: null } },
        select: { accountExternalId: true, accountLabel: true },
      },
    },
  });

  return Option.fromNullable(member).pipe(
    Option.flatMap(authorOf),
    Option.getOrElse((): HostedCommitIdentity => HOSTED_AGENT_IDENTITY),
  );
}).pipe(Effect.withSpan("hostedRepositories.commitAuthor"));
