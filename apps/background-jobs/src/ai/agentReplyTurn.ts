import type { UIMessageStreamWriter } from "ai";
import type { AgentStreamEnd } from "#ai/agentStream";
import type { DeclarationSegmentResult } from "#ai/executeDeclaration";
import type { AgentTurn } from "#ai/types";
import type { AgentUIMessage } from "#exports/ai/index";
import {
  CredentialOwner,
  CurrentUser,
  markBoundAccountAfterFailure,
} from "@reintersect/effect/services";
import { Effect, Option, Ref } from "effect";
import { priorReplyFailure } from "#ai/agentError";
import { openAgentModelStream } from "#ai/agentModelStream";
import { runAgentStream } from "#ai/agentStream";
import { declareOutcome } from "#ai/executeDeclaration";
import { segmentRelativeChunk } from "#ai/segmentRelativeChunk";
import { CodingConversationContext } from "#ai/tools/coding/context";
import { CodingTurnIncompleteError } from "#ai/tools/coding/errors";
import { CodingWorkspace } from "#services/codingWorkspace";

const UNPUBLISHED_CODING_TURN =
  "Coding changes must be committed and submitted to a draft pull request before the turn can finish.";

export interface ReplyAgentTurnOptions {
  readonly turn: AgentTurn;
  readonly writer: UIMessageStreamWriter<AgentUIMessage>;
  readonly streamEnd: Ref.Ref<Option.Option<AgentStreamEnd>>;
  readonly nudgeResult: Ref.Ref<Option.Option<DeclarationSegmentResult>>;
}

export const replyAgentTurn = ({ turn, writer, streamEnd, nudgeResult }: ReplyAgentTurnOptions) =>
  Effect.gen(function* () {
    const codingWorkspace = yield* CodingWorkspace;

    const { user, chatId, modelProvider, modelId, request, refs } = turn;

    return yield* runAgentStream({
      agent: "reintersect",
      writer,
      provider: modelProvider,
      conversationId: chatId,
      streamId: turn.streamId,
      priorFailure: priorReplyFailure(turn.seedMessage),
      openStream: (attempt) => openAgentModelStream({ turn, attempt }),
    }).pipe(
      Effect.tap((end) => Ref.set(streamEnd, Option.some(end))),
      Effect.tap((end) =>
        Effect.transposeMapOption(
          end._tag === "failed" ? end.providerCause : Option.none(),
          (cause) =>
            markBoundAccountAfterFailure({
              owner: CredentialOwner.User({ userId: user.userId }),
              provider: modelProvider,
              modelId,
              affinityKey: chatId,
              cause,
            }),
        ),
      ),
      Effect.tap((end) =>
        Effect.flatMap(Ref.get(refs.segmentStepOffset), (stepOffset) =>
          declareOutcome({
            writer: {
              ...writer,
              write: (chunk) => writer.write(segmentRelativeChunk(chunk, { offset: stepOffset })),
            },
            purpose: turn.purpose,
            end,
            signals: refs.executeSignals,
            declarationContext: refs.declarationContext,
            currentReplyMessageId: refs.currentReplyMessageId,
            nudgeResult,
            model: request.adapter(modelId),
            instructions: request.instructions,
            tools: request.toolsets.executeTools,
            meta: refs.meta,
            modelProvider,
            promptRef: turn.promptRef,
            reasoning: request.reasoning,
            providerOptions: request.providerOptions,
            runtime: turn.runtime,
          }),
        ),
      ),
      Effect.andThen(
        turn.codingEnabled
          ? codingWorkspace.assertTouchedRepositoriesPublished().pipe(
              Effect.provideService(CurrentUser, user),
              Effect.provideService(CodingConversationContext, turn.codingConversationContext),
              Effect.mapError(
                (error) =>
                  new CodingTurnIncompleteError({
                    message: error instanceof Error ? error.message : UNPUBLISHED_CODING_TURN,
                  }),
              ),
              Effect.orDie,
            )
          : Effect.void,
      ),
    );
  });
