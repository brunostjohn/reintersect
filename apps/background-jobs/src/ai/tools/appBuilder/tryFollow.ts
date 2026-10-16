import type { Prisma } from "@reintersect/database/generatedClient";
import type { TryAnswer, TrySettlement, TryTarget } from "./types";
import { PrismaService } from "@reintersect/database";
import { blockDefinitionOf } from "@reintersect/effect/services";
import { Array, Clock, Effect, Match, Option, pipe, Ref, Schedule, Schema } from "effect";
import {
  TRY_APP_PREVIEW_POLL,
  TRY_APP_PREVIEW_TEXT_LIMIT,
  TRY_APP_PREVIEW_UPDATES_LIMIT,
  TRY_APP_PREVIEW_WAIT,
} from "./constants";
import { portableFindings, tryReasonOf } from "./tryFindings";
import { TrySettlements } from "./trySettle";
import { answerText } from "./tryText";

const StoredNotice = Schema.Struct({
  tone: Schema.Literal("neutral", "info", "success", "warning", "danger"),
  text: Schema.String,
});

const TRY_SNAPSHOT_SELECT = {
  status: true,
  failureReason: true,
  failureMessage: true,
  notice: true,
  privateContent: true,
  token: { select: { respondBy: true } },
  blocks: {
    where: { removedAt: null },
    orderBy: { createdAt: "asc" },
    take: 1,
    select: { id: true, appId: true, blockType: true, summary: true, treeText: true, tree: true },
  },
} as const satisfies Prisma.AppInvocationSelect;

type TrySnapshot = Prisma.AppInvocationGetPayload<{ select: typeof TRY_SNAPSHOT_SELECT }>;

export const trySettled = (settlement: TrySettlement) =>
  TrySettlements.$match(settlement, {
    Failed: () => true,
    Deferred: () => false,
    Answered: ({ open }) => !open,
  });

const NO_ANSWER: Omit<TryAnswer, "visibility" | "streaming"> = {
  text: "",
  notice: Option.none(),
  block: Option.none(),
  findings: [],
  open: false,
  updates: [],
};

const previousAnswer = (settlement: TrySettlement) =>
  TrySettlements.$match(settlement, {
    Failed: () => ({ ...NO_ANSWER, visibility: "private" as const, streaming: false }),
    Deferred: ({ visibility, streaming }) => ({ ...NO_ANSWER, visibility, streaming }),
    Answered: (answer): TryAnswer => answer,
  });

interface AnsweredFromOptions {
  readonly snapshot: TrySnapshot;
  readonly previous: TryAnswer;
  readonly target: TryTarget;
  readonly now: Date;
}

const answeredFrom = ({ snapshot, previous, target, now }: AnsweredFromOptions) => {
  const text = Option.match(Option.fromNullable(snapshot.privateContent), {
    onNone: () => previous.text,
    onSome: answerText,
  });
  const block = pipe(
    Array.head(snapshot.blocks),
    Option.map((stored) => ({
      block: {
        blockId: stored.id,
        appId: stored.appId,
        blockType: stored.blockType,
        title: Option.match(blockDefinitionOf(target.manifest, stored.blockType), {
          onNone: () => stored.blockType,
          onSome: ({ title }) => title,
        }),
        summary: stored.summary,
        text: stored.treeText.slice(0, TRY_APP_PREVIEW_TEXT_LIMIT),
      },
      findings: portableFindings(stored.tree),
    })),
  );
  const open =
    previous.streaming &&
    Option.exists(Option.fromNullable(snapshot.token), ({ respondBy }) => respondBy > now);
  const moved = previous.streaming && text !== previous.text && text.length > 0;

  return TrySettlements.Answered({
    visibility: previous.visibility,
    streaming: previous.streaming,
    text,
    notice: Option.orElse(
      Schema.decodeUnknownOption(StoredNotice)(snapshot.notice),
      () => previous.notice,
    ),
    block: Option.orElse(
      Option.map(block, (found) => found.block),
      () => previous.block,
    ),
    findings: Option.match(block, {
      onNone: () => previous.findings,
      onSome: (found) => found.findings,
    }),
    open,
    updates: moved
      ? Array.takeRight([...previous.updates, text], TRY_APP_PREVIEW_UPDATES_LIMIT)
      : previous.updates,
  });
};

interface ReadTryOptions {
  readonly invocationId: string;
  readonly target: TryTarget;
  readonly current: TrySettlement;
}

const readTry = Effect.fn("ai.appBuilder.readTry")(function* ({
  invocationId,
  target,
  current,
}: ReadTryOptions) {
  const db = yield* PrismaService;

  const snapshot = yield* db.appInvocation.findUniqueOrThrow({
    where: { id: invocationId },
    select: TRY_SNAPSHOT_SELECT,
  });
  const now = new Date(yield* Clock.currentTimeMillis);

  return Match.value(snapshot.status).pipe(
    Match.withReturnType<TrySettlement>(),
    Match.when("Failed", () =>
      TrySettlements.Failed({
        reason: tryReasonOf(snapshot.failureReason),
        message: Option.fromNullable(snapshot.failureMessage),
        findings: [],
      }),
    ),
    Match.whenOr("Running", "Deferred", () => current),
    Match.when("Answered", () =>
      answeredFrom({ snapshot, previous: previousAnswer(current), target, now }),
    ),
    Match.exhaustive,
  );
});

export interface FollowTryOptions {
  readonly invocationId: string;
  readonly target: TryTarget;
  readonly settlement: TrySettlement;
}

export const followTry = Effect.fn("ai.appBuilder.followTry")(function* ({
  invocationId,
  target,
  settlement,
}: FollowTryOptions) {
  const latest = yield* Ref.make(settlement);

  yield* Ref.get(latest).pipe(
    Effect.flatMap((current) => readTry({ invocationId, target, current })),
    Effect.tap((next) => Ref.set(latest, next)),
    Effect.repeat({ schedule: Schedule.spaced(TRY_APP_PREVIEW_POLL), until: trySettled }),
    Effect.timeoutOption(TRY_APP_PREVIEW_WAIT),
    Effect.unless(() => trySettled(settlement)),
  );

  return yield* Ref.get(latest);
});
