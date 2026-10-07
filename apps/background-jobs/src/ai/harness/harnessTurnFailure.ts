import type { ModelProvider } from "@reintersect/database";
import type { HarnessKind } from "@reintersect/effect/ai/harness";
import type { UIMessageStreamWriter } from "ai";
import type { InternalAgentErrorOptions, SessionStartAgentErrorOptions } from "#ai/agentErrorCards";
import type { AgentStreamEnd } from "#ai/agentStream";
import type { AgentErrorData, AgentUIMessage } from "#exports/ai/index";
import type { OpenHarnessTurnError } from "./types";
import { classifyHarnessFailure } from "@reintersect/effect/ai/harness";
import {
  AIProviderCause,
  AIProviderCredentialsRejectedCause,
  type AiGenerationError,
} from "@reintersect/effect/errors";
import { failureLogFields } from "@reintersect/effect/services";
import { Effect, HashSet, Option, pipe, Schema } from "effect";
import { toAgentErrorData } from "#ai/agentError";
import {
  internalAgentError,
  publishFailedAgentError,
  sessionStartAgentError,
  sessionUnrecoverableAgentError,
} from "#ai/agentErrorCards";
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

const withoutProviderCause = (data: AgentErrorData): FailedTurnCard => ({
  data,
  providerCause: Option.none(),
});

export const internalCard = (options: InternalAgentErrorOptions) =>
  withoutProviderCause(internalAgentError(options));

const sessionStartCard = (options: SessionStartAgentErrorOptions) =>
  withoutProviderCause(sessionStartAgentError(options));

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

interface AgentProvider {
  readonly agent: HarnessKind;
  readonly provider: ModelProvider;
}

const bridgeFailureCard = (error: AiGenerationError, { agent, provider }: AgentProvider) =>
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
    Option.match({
      onNone: () => sessionStartCard({ agent, provider, reason: "closed" }),
      onSome: providerCard,
    }),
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

export interface EndFailedHarnessTurnOptions extends AgentProvider {
  readonly writer: UIMessageStreamWriter<AgentUIMessage>;
  readonly conversationId: string;
  readonly streamId: string;
}

interface TurnEnd {
  readonly card: FailedTurnCard;
  readonly failure: string;
  readonly cause: unknown;
}

export const endFailedHarnessTurn =
  ({ writer, agent, provider, conversationId, streamId }: EndFailedHarnessTurnOptions) =>
  <R>(turn: Effect.Effect<AgentStreamEnd, OpenHarnessTurnError | HarnessNothingToSendError, R>) => {
    const end = ({ card, failure, cause }: TurnEnd) =>
      Effect.logWarning("The agent turn ended before it streamed", {
        conversationId,
        streamId,
        failure,
        ...failureLogFields(cause),
      }).pipe(Effect.zipRight(writeFailedTurnCard(writer, card)));

    return turn.pipe(
      Effect.catchTags({
        HarnessCredentialsMissingError: (error) =>
          end({
            card: credentialsCard({
              provider: error.provider,
              revoked: false,
              message: error.message,
            }),
            failure: error._tag,
            cause: error,
          }),
        HarnessCredentialsStaleError: (error) =>
          end({
            card: credentialsCard({
              provider: error.provider,
              revoked: true,
              message: error.message,
            }),
            failure: error._tag,
            cause: error,
          }),
        HarnessDisabledError: (error) =>
          end({
            card: sessionStartCard({ agent, provider, reason: "disabled" }),
            failure: error._tag,
            cause: error,
          }),
        HarnessSandboxUnavailableError: (error) =>
          end({
            card: sessionStartCard({ agent, provider, reason: "workspace" }),
            failure: error._tag,
            cause: error,
          }),
        HarnessSessionRestoreError: (error) =>
          end({
            card: withoutProviderCause(
              sessionUnrecoverableAgentError({ agent, provider: error.provider }),
            ),
            failure: error._tag,
            cause: error,
          }).pipe(Effect.annotateLogs("restoreFailure", error.message)),
        HarnessCredentialBrokerError: (error) =>
          end({
            card: sessionStartCard({ agent, provider, reason: "sign-in" }),
            failure: error._tag,
            cause: error,
          }),
        HarnessNothingToSendError: (error) =>
          end({
            card: internalCard({ agent, reason: "nothing-to-send" }),
            failure: error._tag,
            cause: error,
          }),
        CodingPublishFailedError: (error) =>
          end({
            card: withoutProviderCause(
              publishFailedAgentError({ agent, provider, failure: error }),
            ),
            failure: `${error._tag}:${error.reason}`,
            cause: error,
          }),
        AiGenerationError: (error) =>
          end({
            card: bridgeFailureCard(error, { agent, provider }),
            failure: `${error._tag}:${error.cause._tag}`,
            cause: error.cause,
          }),
      }),
      Effect.catchAll((error) =>
        end({
          card: sandboxWentAway(error)
            ? sessionStartCard({ agent, provider, reason: "workspace" })
            : internalCard({ agent }),
          failure: Option.match(Schema.decodeUnknownOption(TaggedFailure)(error), {
            onNone: () => "untagged",
            onSome: ({ _tag }) => _tag,
          }),
          cause: error,
        }),
      ),
    );
  };
