import type { ChainChannel, ReplyChain, ReplyChainOutcome } from "#chatImport/replyChains/types";
import { Array, Clock, Effect, Option, RateLimiter } from "effect";
import {
  CHAT_IMPORT_GROUPING_JEV_CONCURRENCY,
  CHAT_IMPORT_GROUPING_JEV_REQUESTS_PER_SECOND,
} from "#chatImport/grouping/config";
import { buildReplyChains } from "#chatImport/replyChains/chains";
import { askJevAboutChain } from "#chatImport/replyChains/jev";
import { loadChainChannels, loadChainDetails, loadChainRows } from "#chatImport/replyChains/load";
import { REPLY_CHAIN_THRESHOLDS, replyChainJevModel } from "#chatImport/replyChains/questions";
import { replyChainState, stateRowIds } from "#chatImport/replyChains/state";
import { writeChainDecisions } from "#chatImport/replyChains/write";

export const REPLY_CHAIN_BATCH_SIZE = 50;

export const EMPTY_REPLY_CHAIN_OUTCOME: ReplyChainOutcome = {
  candidates: 0,
  accepted: 0,
  attachedToThreads: 0,
  failed: 0,
};

const addOutcomes = (left: ReplyChainOutcome, right: ReplyChainOutcome) => ({
  candidates: left.candidates + right.candidates,
  accepted: left.accepted + right.accepted,
  attachedToThreads: left.attachedToThreads + right.attachedToThreads,
  failed: left.failed + right.failed,
});

interface ClassifyBatchOptions {
  readonly importId: string;
  readonly channel: ChainChannel;
  readonly chains: ReadonlyArray<ReplyChain>;
  readonly model: string;
  readonly limit: RateLimiter.RateLimiter;
}

const classifyBatch = Effect.fn("chatImport.replyChains.classifyBatch")(function* ({
  importId,
  channel,
  chains,
  model,
  limit,
}: ClassifyBatchOptions) {
  const details = yield* loadChainDetails(Array.flatMap(chains, stateRowIds));
  const verdicts = yield* Effect.forEach(
    chains,
    (chain) =>
      askJevAboutChain({
        state: replyChainState({ channel, chain, details }),
        model,
        thresholds: REPLY_CHAIN_THRESHOLDS,
        limit,
      }).pipe(
        Effect.map((verdict) => ({ chain, accepted: verdict.accepted })),
        Effect.either,
      ),
    { concurrency: CHAT_IMPORT_GROUPING_JEV_CONCURRENCY },
  );
  const [failures, decided] = Array.separate(verdicts);
  const accepted = Array.filter(decided, (verdict) => verdict.accepted);
  const checkedAt = new Date(yield* Clock.currentTimeMillis);

  yield* writeChainDecisions({ importId, decided, checkedAt });
  yield* Effect.when(
    Effect.logWarning("Jev could not judge some Discord reply chains; they stay in the archive", {
      importId,
      sourceChannelId: channel.sourceChannelId,
      chains: failures.length,
      reasons: Array.join(Array.dedupe(Array.map(failures, ({ reason }) => reason)), ","),
    }),
    () => Array.isNonEmptyReadonlyArray(failures),
  );

  return {
    candidates: chains.length,
    accepted: accepted.length,
    attachedToThreads: Array.filter(accepted, ({ chain }) => Option.isSome(chain.threadStarter))
      .length,
    failed: failures.length,
  };
});

interface ClassifyChannelOptions {
  readonly importId: string;
  readonly channel: ChainChannel;
  readonly model: string;
  readonly limit: RateLimiter.RateLimiter;
}

const classifyChannel = Effect.fn("chatImport.replyChains.classifyChannel")(function* ({
  importId,
  channel,
  model,
  limit,
}: ClassifyChannelOptions) {
  const rows = yield* loadChainRows({ importId, sourceChannelId: channel.sourceChannelId });
  const chains = buildReplyChains(rows);
  const outcomes = yield* Effect.forEach(Array.chunksOf(chains, REPLY_CHAIN_BATCH_SIZE), (batch) =>
    classifyBatch({ importId, channel, chains: batch, model, limit }),
  );

  return Array.reduce(outcomes, EMPTY_REPLY_CHAIN_OUTCOME, addOutcomes);
});

export const classifyImportReplyChains = Effect.fn("chatImport.replyChains.classify")(function* (
  importId: string,
) {
  const model = yield* replyChainJevModel;

  const limit = yield* RateLimiter.make({
    limit: CHAT_IMPORT_GROUPING_JEV_REQUESTS_PER_SECOND,
    interval: "1 second",
    algorithm: "fixed-window",
  });
  const channels = yield* loadChainChannels(importId);
  const outcomes = yield* Effect.forEach(channels, (channel) =>
    classifyChannel({ importId, channel, model, limit }),
  );
  const outcome = Array.reduce(outcomes, EMPTY_REPLY_CHAIN_OUTCOME, addOutcomes);

  yield* Effect.annotateCurrentSpan({
    "chat_import.id": importId,
    "chat_import.reply_chains.channels": channels.length,
    "chat_import.reply_chains.candidates": outcome.candidates,
    "chat_import.reply_chains.accepted": outcome.accepted,
    "chat_import.reply_chains.failed": outcome.failed,
  });

  return outcome;
}, Effect.scoped);
