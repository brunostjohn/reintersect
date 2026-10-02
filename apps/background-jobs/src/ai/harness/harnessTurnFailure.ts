import type { ModelProvider } from "@reintersect/database";
import type { UIMessageStreamWriter } from "ai";
import type { AgentStreamEnd } from "#ai/agentStream";
import type { AgentErrorData, AgentUIMessage } from "#exports/ai/index";
import type { OpenHarnessTurnError } from "./types";
import { classifyHarnessFailure } from "@reintersect/effect/ai/harness";
import {
  AIProviderCause,
  AIProviderCredentialsRejectedCause,
  type AiGenerationError,
} from "@reintersect/effect/errors";
import { Effect, HashSet, Option, pipe, Schema } from "effect";
import {
  internalAgentError,
  sessionUnrecoverableAgentError,
  toAgentErrorData,
} from "#ai/agentError";
import { AGENT_ERROR_PART_ID } from "#exports/ai/index";

export class HarnessNothingToSendError extends Schema.TaggedError<HarnessNothingToSendError>()(
  "HarnessNothingToSendError",
  { message: Schema.String },
) {}

export interface FailedTurnCard {
  readonly data: AgentErrorData;
  readonly providerCause: Option.Option<AIProviderCause>;
}

const CauseOriginalError = Schema.Struct({ originalError: Schema.OptionFromSelf(Schema.Unknown) });

const TaggedFailure = Schema.Struct({ _tag: Schema.String });

const SANDBOX_GONE_TAGS = HashSet.make(
  "HarnessSandboxUnavailableError",
  "VercelSandboxNotFoundError",
);

const providerCard = (cause: AIProviderCause) => ({
  data: toAgentErrorData({ cause, phase: "failed", attempt: 1 }),
  providerCause: Option.some(cause),
});

export const internalCard = (detail?: string) => ({
  data: internalAgentError(detail),
  providerCause: Option.none<AIProviderCause>(),
});

const sessionUnrecoverableCard = (provider: ModelProvider) => ({
  data: sessionUnrecoverableAgentError(provider),
  providerCause: Option.none<AIProviderCause>(),
});

interface CredentialsCardOptions {
  readonly provider: ModelProvider;
  readonly revoked: boolean;
  readonly message: string;
}

const credentialsCard = ({ provider, revoked, message }: CredentialsCardOptions) =>
  providerCard(
    new AIProviderCredentialsRejectedCause({
      provider,
      status: Option.none(),
      revoked,
      originalError: Option.none(),
      message,
    }),
  );

const bridgeFailureCard = (error: AiGenerationError, provider: ModelProvider) =>
  pipe(
    Option.liftPredicate(error.cause, Schema.is(AIProviderCause)),
    Option.orElse(() =>
      Option.liftPredicate(
        classifyHarnessFailure({
          error: pipe(
            Schema.decodeUnknownOption(CauseOriginalError)(error.cause),
            Option.flatMap(({ originalError }) => originalError),
            Option.getOrElse((): unknown => error.cause),
          ),
          provider,
        }),
        Schema.is(AIProviderCause),
      ),
    ),
    Option.match({ onNone: () => internalCard(), onSome: providerCard }),
  );

export const sandboxWentAway = (error: unknown) =>
  Option.exists(Schema.decodeUnknownOption(TaggedFailure)(error), ({ _tag }) =>
    HashSet.has(SANDBOX_GONE_TAGS, _tag),
  );

export const writeFailedTurnCard = (
  writer: UIMessageStreamWriter<AgentUIMessage>,
  card: FailedTurnCard,
) =>
  Effect.sync(() =>
    writer.write({ type: "data-agentError", id: AGENT_ERROR_PART_ID, data: card.data }),
  ).pipe(
    Effect.as<AgentStreamEnd>({ _tag: "failed", attempt: 1, providerCause: card.providerCause }),
  );

export interface EndFailedHarnessTurnOptions {
  readonly writer: UIMessageStreamWriter<AgentUIMessage>;
  readonly provider: ModelProvider;
  readonly conversationId: string;
}

export const endFailedHarnessTurn =
  ({ writer, provider, conversationId }: EndFailedHarnessTurnOptions) =>
  <R>(turn: Effect.Effect<AgentStreamEnd, OpenHarnessTurnError | HarnessNothingToSendError, R>) => {
    const end = (card: FailedTurnCard, failure: string) =>
      Effect.logWarning("The agent turn ended before it streamed", {
        conversationId,
        failure,
      }).pipe(Effect.zipRight(writeFailedTurnCard(writer, card)));

    return turn.pipe(
      Effect.catchTags({
        HarnessCredentialsMissingError: (error) =>
          end(
            credentialsCard({ provider: error.provider, revoked: false, message: error.message }),
            error._tag,
          ),
        HarnessCredentialsStaleError: (error) =>
          end(
            credentialsCard({ provider: error.provider, revoked: true, message: error.message }),
            error._tag,
          ),
        HarnessDisabledError: (error) => end(internalCard(error.message), error._tag),
        HarnessSandboxUnavailableError: (error) => end(internalCard(error.message), error._tag),
        HarnessSessionRestoreError: (error) =>
          end(sessionUnrecoverableCard(error.provider), error._tag).pipe(
            Effect.annotateLogs("restoreFailure", error.message),
          ),
        HarnessCredentialBrokerError: (error) => end(internalCard(), error._tag),
        HarnessNothingToSendError: (error) => end(internalCard(error.message), error._tag),
        AiGenerationError: (error) =>
          end(bridgeFailureCard(error, provider), `${error._tag}:${error.cause._tag}`),
      }),
      Effect.catchAll((error) =>
        end(
          internalCard(),
          Option.match(Schema.decodeUnknownOption(TaggedFailure)(error), {
            onNone: () => "untagged",
            onSome: ({ _tag }) => _tag,
          }),
        ),
      ),
    );
  };
