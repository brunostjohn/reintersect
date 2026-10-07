import { agentConversationAccessibleBy, PrismaService } from "@reintersect/database";
import { CurrentUser, S3Service } from "@reintersect/effect/services";
import { Array, Effect, Option, Ref, Schema } from "effect";
import { CodingConversationContext } from "#ai/tools/coding/context";
import { CodingActionableError } from "#ai/tools/coding/errors";
import { shellQuote } from "./codingWorkspaceHelpers";
import { GithubCoding } from "./githubCoding";

export const AGENT_GIT_NAME = "Reintersect Agent";

const GITHUB_AVATAR_ORIGIN = "https://avatars.githubusercontent.com";
const GITHUB_ACCOUNT_ID = /^\d+$/u;
const GITHUB_LOGIN = /^[a-z\d](?:[a-z\d-]*[a-z\d])?$/iu;

const GitIdentity = Schema.Struct({
  name: Schema.String.pipe(Schema.minLength(1), Schema.pattern(/^[^<>\p{Cc}\p{Zl}\p{Zp}]+$/u)),
  email: Schema.String.pipe(
    Schema.pattern(/^[^\s<>\p{Cc}\p{Zl}\p{Zp}]+@[^\s<>\p{Cc}\p{Zl}\p{Zp}]+$/u),
  ),
});

interface CommitIdentity {
  readonly name: string;
  readonly email: string;
}

interface CommitAttribution {
  readonly author: CommitIdentity;
  readonly committer: CommitIdentity;
  readonly coAuthors: ReadonlyArray<CommitIdentity>;
}

interface AttributedCommitOptions {
  readonly message: string;
  readonly attribution: CommitAttribution;
}

interface GithubConnection {
  readonly accountExternalId: string | null;
  readonly accountLabel: string | null;
}

interface GithubAccount {
  readonly id: string;
  readonly login: string;
}

const githubAccount = (connection: GithubConnection | undefined) =>
  Option.all({
    id: Option.fromNullable(connection?.accountExternalId).pipe(
      Option.filter((value) => GITHUB_ACCOUNT_ID.test(value)),
    ),
    login: Option.fromNullable(connection?.accountLabel).pipe(
      Option.filter((value) => GITHUB_LOGIN.test(value)),
    ),
  });

interface ProfileSource {
  readonly image: string | null;
  readonly account: Option.Option<GithubAccount>;
}

interface CommitProfile {
  readonly login: string | undefined;
  readonly avatarUrl: string | undefined;
}

const attributionWith = <R>(
  profileOf: (source: ProfileSource) => Effect.Effect<CommitProfile, never, R>,
) =>
  Effect.gen(function* () {
    const db = yield* PrismaService;
    const github = yield* GithubCoding;
    const { orgId } = yield* CurrentUser;
    const context = yield* CodingConversationContext;

    const conversation = yield* db.memberAgentConversation
      .findFirst({
        where: { id: context.conversationId, organizationId: orgId, deletedAt: null },
        select: { memberId: true },
      })
      .pipe(
        Effect.flatMap(Option.fromNullable),
        Effect.catchTag(
          "NoSuchElementException",
          () =>
            new CodingActionableError({
              code: "GIT_IDENTITY_MISSING",
              message: "The session owner is unavailable for commit attribution.",
            }),
        ),
      );
    const initiator =
      context.attributionMemberId === undefined
        ? undefined
        : yield* Ref.get(context.attributionMemberId);
    const authorId = initiator ?? conversation.memberId;
    const members = yield* db.member.findMany({
      where: {
        organizationId: orgId,
        deactivated: false,
        OR: [
          { id: { in: [authorId, conversation.memberId] } },
          {
            memberAgentConversationParticipants: {
              some: { conversationId: context.conversationId },
            },
          },
        ],
      },
      select: {
        id: true,
        userId: true,
        user: { select: { name: true, email: true, image: true } },
        integrationConnections: {
          where: { provider: "Github", githubProviderSpecifics: { revokedAt: null } },
          select: { accountExternalId: true, accountLabel: true },
        },
      },
      orderBy: { id: "asc" },
    });
    const credited = yield* Effect.filter(members, (member) =>
      db.memberAgentConversation
        .findFirst({
          where: {
            id: context.conversationId,
            organizationId: orgId,
            ...agentConversationAccessibleBy({ memberId: member.id, userId: member.userId, orgId }),
          },
          select: { id: true },
        })
        .pipe(Effect.map((accessible) => accessible !== null)),
    );
    const identities = yield* Effect.forEach(credited, (member) =>
      Effect.gen(function* () {
        const account = githubAccount(member.integrationConnections[0]);
        const identity = Option.match(account, {
          onNone: () => ({ name: member.user.name.trim(), email: member.user.email.trim() }),
          onSome: ({ id, login }) => ({
            name: login,
            email: `${id}+${login}@users.noreply.github.com`,
          }),
        });
        const profile = yield* profileOf({ image: member.user.image, account });

        return yield* Schema.decodeUnknown(GitIdentity)(identity).pipe(
          Effect.map((value) => ({ ...value, ...profile, memberId: member.id })),
          Effect.catchTag(
            "ParseError",
            () =>
              new CodingActionableError({
                code: "GIT_IDENTITY_MISSING",
                message: "A participant's name or email cannot be used for Git attribution.",
                suggestedRecovery:
                  "Update the participant's account name or email, then try again.",
              }),
          ),
        );
      }),
    );
    const author = yield* Array.findFirst(identities, ({ memberId }) => memberId === authorId).pipe(
      Effect.catchTag(
        "NoSuchElementException",
        () =>
          new CodingActionableError({
            code: "GIT_IDENTITY_MISSING",
            message: "The commit author no longer has access to this session.",
          }),
      ),
    );
    const committer = yield* github.agentIdentity(orgId);
    const coAuthors = Array.dedupeWith(
      [committer, ...identities].filter(
        ({ email }) => email.toLowerCase() !== author.email.toLowerCase(),
      ),
      (left, right) => left.email.toLowerCase() === right.email.toLowerCase(),
    );

    return {
      author: {
        name: author.name,
        email: author.email,
        login: author.login,
        avatarUrl: author.avatarUrl,
      },
      committer,
      coAuthors,
    };
  });

export const resolveCommitAttribution = Effect.gen(function* () {
  const { getFileIfKey } = yield* S3Service;

  return yield* attributionWith(({ image, account }) =>
    Option.match(account, {
      onNone: () =>
        getFileIfKey({ key: image }).pipe(
          Effect.map((avatarUrl): CommitProfile => ({ login: undefined, avatarUrl })),
          Effect.orElseSucceed((): CommitProfile => ({ login: undefined, avatarUrl: undefined })),
        ),
      onSome: ({ id, login }) =>
        Effect.succeed<CommitProfile>({ login, avatarUrl: `${GITHUB_AVATAR_ORIGIN}/u/${id}?v=4` }),
    }),
  );
});

export const resolveShellAttribution = attributionWith(({ account }) =>
  Effect.succeed<CommitProfile>({
    login: Option.getOrUndefined(Option.map(account, ({ login }) => login)),
    avatarUrl: undefined,
  }),
);

export const coAuthorTrailer = ({ name, email }: CommitIdentity) =>
  `Co-authored-by: ${name} <${email}>`;

export const attributedCommitCommand = (options: AttributedCommitOptions) => {
  const message = options.message.trim();
  const trailers = options.attribution.coAuthors.map(coAuthorTrailer);

  return `GIT_AUTHOR_NAME=${shellQuote(options.attribution.author.name)} GIT_AUTHOR_EMAIL=${shellQuote(options.attribution.author.email)} GIT_COMMITTER_NAME=${shellQuote(options.attribution.committer.name)} GIT_COMMITTER_EMAIL=${shellQuote(options.attribution.committer.email)} git -c user.name=${shellQuote(options.attribution.committer.name)} -c user.email=${shellQuote(options.attribution.committer.email)} commit -m ${shellQuote(`${message}\n\n${trailers.join("\n")}`)}`;
};
