import type { CodingReviewUnavailableReason } from "@reintersect/effect/codingReview";
import type {
  ReviewProgramDiffInput,
  ReviewProgramFileInput,
  ReviewProgramPatchesInput,
} from "@reintersect/effect/codingReviewProgram";
import { agentConversationWritableBy, PrismaService } from "@reintersect/database";
import { runReviewProgram } from "@reintersect/effect/codingReviewProgram";
import { GenericError, NotFoundError } from "@reintersect/effect/errors";
import { VercelSandbox } from "@reintersect/effect/services";
import { Array, Effect, Either, Option, Schema } from "effect";
import { CurrentPaid } from "#middleware/paid/definition";

const REVIEW_UNAVAILABLE_MESSAGE = "The changes can't be read right now";

export const reviewUnavailable = () => new GenericError({ message: REVIEW_UNAVAILABLE_MESSAGE });

export const unavailable = (reason: CodingReviewUnavailableReason) =>
  ({ _tag: "Unavailable", reason }) as const;

export const reviewWorkspace = Effect.fn("chat.codingReview.workspace")(function* (
  conversationId: string,
  repositoryId: string | undefined,
) {
  const db = yield* PrismaService;
  const { member, org, user } = yield* CurrentPaid;

  const conversation = yield* db.memberAgentConversation
    .findFirst({
      where: {
        id: conversationId,
        AND: [agentConversationWritableBy({ memberId: member.id, orgId: org.id, userId: user.id })],
      },
      select: {
        codingSandbox: {
          select: {
            state: true,
            vercelSandboxName: true,
            repositories: {
              orderBy: { createdAt: "asc" },
              select: {
                id: true,
                githubRepositoryId: true,
                owner: true,
                name: true,
                localPath: true,
                defaultBranch: true,
                baseSha: true,
              },
            },
          },
        },
      },
    })
    .pipe(
      Effect.mapError(reviewUnavailable),
      Effect.map(Option.fromNullable),
      Effect.flatMap(
        Option.match({
          onNone: () => Effect.fail(new NotFoundError({ message: "Chat not found" })),
          onSome: Effect.succeed,
        }),
      ),
    );

  const sandbox = conversation.codingSandbox;
  const repositories = sandbox?.repositories ?? [];
  const selected = Array.findFirst(
    repositories,
    ({ githubRepositoryId }) => githubRepositoryId === repositoryId,
  ).pipe(Option.orElse(() => Array.head(repositories)));

  if (sandbox === null || Option.isNone(selected)) return Either.left(unavailable("noRepository"));

  return Either.right({
    state: sandbox.state,
    sandboxName: sandbox.vercelSandboxName,
    repositories,
    repository: selected.value,
  });
});

interface ListedRepositoryRow {
  readonly githubRepositoryId: string;
  readonly owner: string;
  readonly name: string;
  readonly defaultBranch: string;
}

export const listedRepositories = (repositories: ReadonlyArray<ListedRepositoryRow>) =>
  repositories.map((row) => ({
    repositoryId: row.githubRepositoryId,
    fullName: `${row.owner}/${row.name}`,
    defaultBranch: row.defaultBranch,
  }));

type RunReviewOptions =
  | { readonly command: "diff"; readonly input: ReviewProgramDiffInput }
  | { readonly command: "patches"; readonly input: ReviewProgramPatchesInput }
  | { readonly command: "file"; readonly input: ReviewProgramFileInput };

export interface ReviewTarget {
  readonly sandboxName: string;
  readonly cwd: string;
}

export const runReview = Effect.fn("chat.codingReview.run")(function* (
  { sandboxName, cwd }: ReviewTarget,
  { command, input }: RunReviewOptions,
) {
  const provider = yield* VercelSandbox;

  return yield* provider.getSandboxWithoutResume(sandboxName).pipe(
    Effect.flatMap((sandbox) => runReviewProgram(sandbox, { cwd, command, input })),
    Effect.map(Option.some),
    Effect.catchTags({
      VercelSandboxNotFoundError: () => Effect.succeedNone,
      VercelSandboxConflictError: () => Effect.succeedNone,
    }),
    Effect.mapError(reviewUnavailable),
    Effect.scoped,
  );
});

export const decodeProgramOutput = <A, I>(schema: Schema.Schema<A, I>, stdout: string) =>
  Schema.decodeUnknown(Schema.parseJson(schema))(stdout).pipe(Effect.mapError(reviewUnavailable));
