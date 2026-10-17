import type { ProactiveCase } from "@reintersect/effect/schema/circleChat";
import type { ProactiveMode } from "./config.ts";
import type { ProactiveLogOutput, ProactiveLogRow } from "./ledger.ts";
import type {
  ProactiveCheck,
  ProactiveContext,
  ProactiveLogVerdict,
  ProactiveResult,
  ProactiveSpeech,
} from "./types.ts";
import { Effect, Option } from "effect";
import { loadCircleLedger, loadSpokenKeys, writeProactiveLog } from "./ledger.ts";
import { rateLimitReason } from "./limits.ts";
import { postProactiveMessage } from "./post.ts";

export interface SettleCheckOptions {
  readonly context: ProactiveContext;
  readonly proactiveCase: ProactiveCase;
  readonly check: ProactiveCheck;
  readonly mode: ProactiveMode;
}

const checked = (verdict: ProactiveLogVerdict): ProactiveResult => ({ _tag: "Checked", verdict });

const speechFields = (speech: ProactiveSpeech) => ({
  keys: speech.keys,
  text: speech.text,
  citations: speech.citations,
  decisionId: Option.getOrUndefined(speech.decisionId),
  relatedPostId: Option.getOrUndefined(speech.relatedPostId),
});

export const settleCheck = Effect.fn("circleChat.proactive.settle")(function* ({
  context,
  proactiveCase,
  check,
  mode,
}: SettleCheckOptions) {
  const { circle, card, requestKey, nowMs } = context;

  const log = (
    output: Omit<ProactiveLogOutput, "proactiveCase" | "mode" | "answer">,
    outcome: ProactiveLogRow["outcome"],
  ) =>
    writeProactiveLog({
      teamId: circle.teamId,
      postId: card.postId,
      cardRevision: card.revision,
      requestKey,
      call: check.call,
      input: check.input,
      output: { ...output, proactiveCase, mode, answer: Option.getOrUndefined(check.answer) },
      outcome,
      atMs: nowMs,
    });

  if (check.verdict._tag === "Silent") {
    const verdict = Option.isSome(check.failure) ? "failed" : "silent";

    yield* log(
      { verdict, reason: check.verdict.reason, keys: [] },
      Option.getOrElse(check.failure, () => "logged" as const),
    );

    return checked(verdict);
  }

  const { speech } = check.verdict;
  const ledger = yield* loadCircleLedger({ teamId: circle.teamId, nowMs });
  const spokenKeys = yield* loadSpokenKeys(speech.keys);
  const limited = rateLimitReason({
    ledger,
    proactiveCase,
    postId: card.postId,
    nowMs,
    keys: speech.keys,
    spokenKeys,
  });

  if (Option.isSome(limited)) {
    yield* log(
      { verdict: "rate_limited", reason: limited.value, ...speechFields(speech) },
      "logged",
    );

    return checked("rate_limited");
  }
  if (mode === "would_speak") {
    yield* log({ verdict: "would_speak", ...speechFields(speech) }, "logged");

    return checked("would_speak");
  }

  yield* log({ verdict: "posted", ...speechFields(speech) }, "logged");

  const proactiveId = yield* postProactiveMessage({ context, proactiveCase, speech }).pipe(
    Effect.tapError(() =>
      log({ verdict: "failed", reason: "post_failed", ...speechFields(speech) }, "failed"),
    ),
  );

  yield* log({ verdict: "posted", proactiveId, ...speechFields(speech) }, "applied");

  return checked("posted");
});
