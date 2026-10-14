import type { ChatImportProviderLabel } from "@reintersect/chat-import";
import type {
  ChannelKindDecided,
  ChannelKindQuestion,
  ImportedCircleKind,
} from "@reintersect/chat-import/channelKind";
import type { ReasoningEffort } from "#ai";
import {
  CHANNEL_KIND_PROMPT_VERSION,
  CHANNEL_KIND_QUESTIONS_PER_CALL,
  ChannelKindAnswersSchema,
  channelKindPrompt,
  decideChannelKind,
  resolveChannelKind,
} from "@reintersect/chat-import/channelKind";
import { PrismaService } from "@reintersect/database";
import { Prisma } from "@reintersect/database/generatedClient";
import { Array, Effect, HashMap, Number, Option, pipe } from "effect";
import { generateObject } from "#ai";
import { makeModelRetrySchedule, withModelRetry } from "#ai/modelResilience";
import { decodeKindEvidence } from "#chatImport/channelKind/evidence";

const KIND_QUESTION_CONCURRENCY = 4;

const withKindRetry = withModelRetry(
  makeModelRetrySchedule({ base: "1 second", delayCap: "10 seconds", totalBudget: "1 minute" }),
);

export interface ChannelKindModel {
  readonly model: string;
  readonly providerOrder?: ReadonlyArray<string>;
  readonly allowFallbacks?: boolean;
  readonly reasoningEffort?: ReasoningEffort;
}

interface AskChannelKindsOptions extends ChannelKindModel {
  readonly providerLabel: ChatImportProviderLabel;
  readonly questions: ReadonlyArray<ChannelKindQuestion>;
}

export const askChannelKinds = Effect.fn("chatImport.channelKind.ask")(function* ({
  providerLabel,
  questions,
  model,
  providerOrder,
  allowFallbacks,
  reasoningEffort,
}: AskChannelKindsOptions) {
  const outcomes = yield* Effect.forEach(
    Array.chunksOf(questions, CHANNEL_KIND_QUESTIONS_PER_CALL),
    (batch) =>
      generateObject({
        model,
        prompt: channelKindPrompt({ providerLabel, questions: batch }),
        schema: ChannelKindAnswersSchema,
        reasoningEffort,
        providerOrder,
        allowFallbacks,
        observability: {
          spanName: "chat_import_channel_kind",
          prompt: { name: "chat_import_channel_kind", version: CHANNEL_KIND_PROMPT_VERSION },
        },
      }).pipe(
        withKindRetry,
        Effect.map((response) => ({
          answers: response.value.answers,
          costUsd: Option.fromNullable(response.costUsd),
        })),
        Effect.mapError((error) => ({ channels: batch.length, reason: error._tag })),
        Effect.either,
      ),
    { concurrency: KIND_QUESTION_CONCURRENCY },
  );
  const [failures, answered] = Array.separate(outcomes);

  yield* Effect.annotateCurrentSpan({
    "chat_import.channel_kind.batches": outcomes.length,
    "chat_import.channel_kind.failed_batches": failures.length,
  });
  yield* Effect.logWarning("Channel kind questions failed; those channels become chat circles", {
    failedBatches: failures.length,
    channels: Number.sumAll(Array.map(failures, ({ channels }) => channels)),
    reasons: Array.join(Array.dedupe(Array.map(failures, ({ reason }) => reason)), ","),
  }).pipe(Effect.when(() => Array.isNonEmptyReadonlyArray(failures)));

  return {
    answers: HashMap.fromIterable(
      Array.flatMap(answered, ({ answers }) =>
        Array.map(answers, ({ handle, kind }) => [handle, kind] as const),
      ),
    ),
    costUsd: Array.match(Array.getSomes(Array.map(answered, ({ costUsd }) => costUsd)), {
      onEmpty: () => Option.none<number>(),
      onNonEmpty: (costs) => Option.some(Number.sumAll(costs)),
    }),
  };
});

export interface ProposeChannelKindsOptions extends ChannelKindModel {
  readonly importId: string;
  readonly providerLabel: ChatImportProviderLabel;
}

export const proposeChannelKinds = Effect.fn("chatImport.channelKind.propose")(function* ({
  importId,
  providerLabel,
  ...model
}: ProposeChannelKindsOptions) {
  const db = yield* PrismaService;

  const channels = yield* db.chatImportChannel.findMany({
    where: { importId },
    orderBy: { sourceChannelId: "asc" },
    select: {
      sourceChannelId: true,
      name: true,
      purpose: true,
      kind: true,
      memberCount: true,
      kindEvidence: true,
      proposedKind: true,
      kindSource: true,
    },
  });
  const judged = Array.map(channels, (channel, index) => {
    const evidence = decodeKindEvidence(channel.kindEvidence);

    return {
      channel,
      handle: `c${index + 1}`,
      evidence,
      verdict: decideChannelKind({
        name: channel.name,
        providerKind: channel.kind,
        memberCount: channel.memberCount,
        ...evidence,
      }),
    };
  });
  const undecided = Array.filter(judged, ({ verdict }) => verdict._tag === "Undecided");
  const [unasked, remembered] = Array.partition(
    undecided,
    ({ channel }) => channel.kindSource === "model" && channel.proposedKind !== null,
  );
  const asked = yield* askChannelKinds({
    providerLabel,
    ...model,
    questions: Array.map(
      unasked,
      ({ channel, handle, evidence, verdict }): ChannelKindQuestion => ({
        handle,
        name: channel.name,
        purpose: channel.purpose,
        memberCount: channel.memberCount,
        nameHint: verdict._tag === "Undecided" && verdict.nameHint,
        shape: evidence.shape,
      }),
    ),
  }).pipe(
    Effect.when(() => Array.isNonEmptyReadonlyArray(unasked)),
    Effect.map(
      Option.getOrElse(() => ({
        answers: HashMap.empty<string, ImportedCircleKind>(),
        costUsd: Option.none<number>(),
      })),
    ),
  );
  const savedAnswers = HashMap.fromIterable(
    Array.filterMap(remembered, ({ channel, handle }) =>
      Option.map(Option.fromNullable(channel.proposedKind), (kind) => [handle, kind] as const),
    ),
  );
  const decisions = Array.map(judged, ({ channel, handle, verdict }) => ({
    sourceChannelId: channel.sourceChannelId,
    decision: resolveChannelKind(
      verdict,
      Option.orElse(HashMap.get(asked.answers, handle), () => HashMap.get(savedAnswers, handle)),
    ),
  }));

  yield* db
    .$executeRaw(
      Prisma.sql`
        UPDATE "ChatImportChannel" AS c
        SET "proposedKind" = v.kind::"TeamKind",
          "kindSource" = v.source::"ChatImportKindSource",
          "updatedAt" = (now() AT TIME ZONE 'UTC')
        FROM unnest(
          ${Array.map(decisions, ({ sourceChannelId }) => sourceChannelId)}::text[],
          ${Array.map(decisions, ({ decision }) => decision.kind)}::text[],
          ${Array.map(decisions, ({ decision }) => decision.source)}::text[]
        ) AS v(source_channel_id, kind, source)
        WHERE c."importId" = ${importId} AND c."sourceChannelId" = v.source_channel_id
      `,
    )
    .pipe(Effect.when(() => Array.isNonEmptyReadonlyArray(decisions)));
  yield* Effect.annotateCurrentSpan({
    "chat_import.id": importId,
    "chat_import.channel_kind.channels": decisions.length,
    "chat_import.channel_kind.asked": unasked.length,
    "chat_import.channel_kind.answered": HashMap.size(asked.answers),
    "chat_import.channel_kind.posts": Array.filter(
      decisions,
      ({ decision }) => decision.kind === "posts",
    ).length,
  });

  return {
    kinds: new Map(
      pipe(
        decisions,
        Array.map(({ sourceChannelId, decision }): readonly [string, ChannelKindDecided] => [
          sourceChannelId,
          decision,
        ]),
      ),
    ),
    costUsd: asked.costUsd,
    asked: unasked.length,
  };
});
