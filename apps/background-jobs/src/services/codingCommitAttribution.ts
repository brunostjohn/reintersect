import { agentConversationAccessibleBy, PrismaService } from "@reintersect/database";
import { CurrentUser } from "@reintersect/effect/services";
import { Array, Effect, Option, Ref, Schema } from "effect";
import { CodingConversationContext } from "#ai/tools/coding/context";
import { CodingActionableError } from "#ai/tools/coding/errors";
import { shellQuote } from "./codingWorkspaceHelpers";
import { GithubCoding } from "./githubCoding";

export const AGENT_GIT_NAME = "Reintersect Agent";

const GitIdentity = Schema.Struct({
  name: Schema.String.pipe(Schema.minLength(1), Schema.pattern(/^[^<>\p{Cc}\p{Zl}\p{Zp}]+$/u)),
  email: Schema.String.pipe(
    Schema.pattern(/^[^\s<>\p{Cc}\p{Zl}\p{Zp}]+@[^\s<>\p{Cc}\p{Zl}\p{Zp}]+$/u),
  ),
});

export const resolveCommitAttribution = Effect.gen(function* () {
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
          memberAgentConversationParticipants: { some: { conversationId: context.conversationId } },
        },
      ],
    },
    select: {
      id: true,
      userId: true,
      user: { select: { name: true, email: true } },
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
  const identities = yield* Effect.forEach(credited, (member) => {
    const [github] = member.integrationConnections;
    const githubId = github?.accountExternalId ?? "";
    const githubLogin = github?.accountLabel ?? "";
    const githubAvailable =
      /^\d+$/.test(githubId) && /^[a-z\d](?:[a-z\d-]*[a-z\d])?$/i.test(githubLogin);
    const identity = githubAvailable
      ? {
          name: githubLogin,
          email: `${githubId}+${githubLogin}@users.noreply.github.com`,
        }
      : { name: member.user.name.trim(), email: member.user.email.trim() };

    return Schema.decodeUnknown(GitIdentity)(identity).pipe(
      Effect.map((value) => ({ ...value, memberId: member.id })),
      Effect.catchTag(
        "ParseError",
        () =>
          new CodingActionableError({
            code: "GIT_IDENTITY_MISSING",
            message: "A participant's name or email cannot be used for Git attribution.",
            suggestedRecovery: "Update the participant's account name or email, then try again.",
          }),
      ),
    );
  });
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

  return { author: { name: author.name, email: author.email }, committer, coAuthors };
});

export const attributedCommitCommand = (options: {
  readonly message: string;
  readonly attribution: Effect.Effect.Success<typeof resolveCommitAttribution>;
}) => {
  const message = options.message.trim();
  const trailers = options.attribution.coAuthors.map(
    ({ name, email }) => `Co-authored-by: ${name} <${email}>`,
  );

  return `GIT_AUTHOR_NAME=${shellQuote(options.attribution.author.name)} GIT_AUTHOR_EMAIL=${shellQuote(options.attribution.author.email)} GIT_COMMITTER_NAME=${shellQuote(options.attribution.committer.name)} GIT_COMMITTER_EMAIL=${shellQuote(options.attribution.committer.email)} git -c user.name=${shellQuote(options.attribution.committer.name)} -c user.email=${shellQuote(options.attribution.committer.email)} commit -m ${shellQuote(`${message}\n\n${trailers.join("\n")}`)}`;
};
