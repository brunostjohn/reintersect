import type { ModelProvider } from "@reintersect/database";
import type { AgentConversationPurpose } from "@reintersect/effect/schema";
import type { UIMessageStreamWriter } from "ai";
import type { AgentStreamEnd } from "#ai/agentStream";
import type { TurnUser } from "#ai/agentTurnContext";
import type { DeclarationSegmentResult, ExecuteSignals } from "#ai/executeDeclaration";
import type { CodingConversationContextValue } from "#ai/tools/coding/context";
import type { AgentUIMessage } from "#exports/ai/index";
import { CurrentUser } from "@reintersect/effect/services";
import { Effect, Match, Option, Ref } from "effect";
import { draftPublishedNote } from "#ai/agentErrorCards";
import { systemEventToMarkdown } from "#ai/eventsToUiMessages";
import { needsDeclaration } from "#ai/executeDeclaration";
import { EXECUTE_DECLARATION_KIND, EXECUTE_DECLARATION_NUDGE } from "#ai/prompts/index";
import { CodingConversationContext } from "#ai/tools/coding/context";
import {
  type CodingCommitRejectedError,
  type CodingEnvironmentUnavailableError,
  CodingPublishFailedError,
} from "#ai/tools/coding/errors";
import { CodingWorkspace } from "#services/codingWorkspace";

export const EXECUTE_DECLARATION_PROMPT = systemEventToMarkdown({
  kind: EXECUTE_DECLARATION_KIND,
  body: EXECUTE_DECLARATION_NUDGE,
});

const DRAFT_PUBLISHED_PART_PREFIX = "agent-error-published";

const UNCHECKED_CHANGES =
  "The coding environment couldn't check whether this turn's changes were published.";

export interface DeclareHarnessOutcomeOptions<E, R> {
  readonly purpose: AgentConversationPurpose;
  readonly end: AgentStreamEnd;
  readonly signals: ExecuteSignals;
  readonly waitingOnMember: boolean;
  readonly nudgeResult: Ref.Ref<Option.Option<DeclarationSegmentResult>>;
  readonly followUp: (prompt: string) => Effect.Effect<DeclarationSegmentResult, E, R>;
}

export const declareHarnessOutcome = Effect.fn("ai.harness.declareOutcome")(function* <E, R>(
  options: DeclareHarnessOutcomeOptions<E, R>,
) {
  const declared = yield* Ref.get(options.signals.declared);
  const awaitingClient = yield* Ref.get(options.signals.awaitingClient);

  const undeclared = needsDeclaration({
    purpose: options.purpose,
    end: options.end,
    declared,
    awaitingClient: awaitingClient || options.waitingOnMember,
  });

  if (!undeclared) return;

  const result = yield* options.followUp(EXECUTE_DECLARATION_PROMPT);

  yield* Ref.set(options.nudgeResult, Option.some(result));
});

export interface AssertHarnessPublishedOptions {
  readonly user: TurnUser;
  readonly coding: CodingConversationContextValue;
  readonly writer: UIMessageStreamWriter<AgentUIMessage>;
  readonly provider: ModelProvider;
}

type PublishCheckFailure =
  | CodingPublishFailedError
  | CodingCommitRejectedError
  | CodingEnvironmentUnavailableError
  | { readonly _tag: string };

const publishCheckFailure = Match.type<PublishCheckFailure>().pipe(
  Match.tag("CodingPublishFailedError", (error) => error),
  Match.tag(
    "CodingCommitRejectedError",
    ({ message }) => new CodingPublishFailedError({ reason: "unpublished", message }),
  ),
  Match.tag(
    "CodingEnvironmentUnavailableError",
    ({ message }) => new CodingPublishFailedError({ reason: "environment", message }),
  ),
  Match.orElse(
    () => new CodingPublishFailedError({ reason: "environment", message: UNCHECKED_CHANGES }),
  ),
);

export const assertHarnessRepositoriesPublished = Effect.fn("ai.harness.assertPublished")(
  function* ({ coding, writer, provider }: AssertHarnessPublishedOptions) {
    const codingWorkspace = yield* CodingWorkspace;

    if (coding.autoPublish !== true) {
      yield* codingWorkspace.assertTouchedRepositoriesPublished();

      return [];
    }

    const published = yield* codingWorkspace.publishOpenedRepositories();

    yield* Effect.forEach(
      published,
      (repository, index) =>
        Effect.sync(() =>
          writer.write({
            type: "data-agentError",
            id: `${DRAFT_PUBLISHED_PART_PREFIX}-${index + 1}`,
            data: draftPublishedNote({ provider, published: repository }),
          }),
        ),
      { discard: true },
    );
    yield* codingWorkspace.assertOpenedRepositoriesPublished();

    return published;
  },
  (effect, { user, coding }) =>
    effect.pipe(
      Effect.mapError(publishCheckFailure),
      Effect.provideService(CurrentUser, user),
      Effect.provideService(CodingConversationContext, coding),
    ),
);
