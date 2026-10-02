import type { AgentConversationPurpose } from "@reintersect/effect/schema";
import type { AgentStreamEnd } from "#ai/agentStream";
import type { TurnUser } from "#ai/agentTurnContext";
import type { DeclarationSegmentResult, ExecuteSignals } from "#ai/executeDeclaration";
import type { CodingConversationContextValue } from "#ai/tools/coding/context";
import { CurrentUser } from "@reintersect/effect/services";
import { Effect, Option, Ref } from "effect";
import { systemEventToMarkdown } from "#ai/eventsToUiMessages";
import { needsDeclaration } from "#ai/executeDeclaration";
import { EXECUTE_DECLARATION_KIND, EXECUTE_DECLARATION_NUDGE } from "#ai/prompts/index";
import { CodingConversationContext } from "#ai/tools/coding/context";
import { CodingTurnIncompleteError } from "#ai/tools/coding/errors";
import { CodingWorkspace } from "#services/codingWorkspace";

export const EXECUTE_DECLARATION_PROMPT = systemEventToMarkdown({
  kind: EXECUTE_DECLARATION_KIND,
  body: EXECUTE_DECLARATION_NUDGE,
});

const UNPUBLISHED_CHANGES =
  "Coding changes must be committed and submitted to a draft pull request before the turn can finish.";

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
}

export const assertHarnessRepositoriesPublished = Effect.fn("ai.harness.assertPublished")(
  function* ({ user, coding }: AssertHarnessPublishedOptions) {
    const codingWorkspace = yield* CodingWorkspace;

    yield* codingWorkspace.assertTouchedRepositoriesPublished().pipe(
      Effect.provideService(CurrentUser, user),
      Effect.provideService(CodingConversationContext, coding),
      Effect.mapError(
        (error) =>
          new CodingTurnIncompleteError({
            message: error instanceof Error ? error.message : UNPUBLISHED_CHANGES,
          }),
      ),
      Effect.orDie,
    );
  },
);
