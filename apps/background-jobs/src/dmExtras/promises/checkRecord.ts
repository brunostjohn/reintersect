import type { PromiseSource } from "@reintersect/chat-structuring/contract";
import { PrismaService } from "@reintersect/database";
import { AnalyticsService } from "@reintersect/effect/services";
import { Effect, HashMap, Option } from "effect";
import { PROMISE_CHECK_PROMPT_VERSION } from "#dmExtras/constants";
import { userIdsOf } from "./write.ts";

export type PromiseCheckVerdictName = "stands" | "moved" | "closed" | "done" | "notPromise";

export interface PromiseCheckSubject {
  readonly organizationId: string;
  readonly source: PromiseSource;
  readonly teamId: string | null;
  readonly lineMessageId: string | null;
  readonly taskLogId: string | null;
}

export interface PromiseCheckRecord {
  readonly promiseId: string;
  readonly checkKey: string;
  readonly verdict: PromiseCheckVerdictName;
  readonly modelVerdict: PromiseCheckVerdictName | null;
  readonly kind: string | null;
  readonly confidence: number | null;
  readonly evidenceKey: string | null;
  readonly evidenceMessageId: string | null;
  readonly evidenceByMemberId: string | null;
  readonly readThroughAt: Date;
  readonly messageCount: number;
  readonly subject: PromiseCheckSubject;
  readonly nowMs: number;
}

export const recordPromiseCheck = Effect.fn("dmExtras.promises.check.record")(function* ({
  promiseId,
  evidenceMessageId,
  subject,
  nowMs,
  ...read
}: PromiseCheckRecord) {
  const db = yield* PrismaService;

  const row = {
    ...read,
    extractorVersion: PROMISE_CHECK_PROMPT_VERSION,
    checkedAt: new Date(nowMs),
  };
  const run = yield* db.memberPromiseCheckRun.create({
    data: { promiseId, ...subject, ...row, evidenceMessageId },
    select: { id: true },
  });

  yield* db.memberPromiseCheck.upsert({
    where: { promiseId },
    create: { promiseId, ...row },
    update: row,
  });

  return run.id;
});

export interface TouchPromiseCheckOptions {
  readonly promiseId: string;
  readonly checkKey: string;
  readonly readThroughAt: Date;
  readonly nowMs: number;
}

export const touchPromiseCheck = Effect.fn("dmExtras.promises.check.touch")(function* ({
  promiseId,
  checkKey,
  readThroughAt,
  nowMs,
}: TouchPromiseCheckOptions) {
  const db = yield* PrismaService;

  const checkedAt = new Date(nowMs);

  yield* db.memberPromiseCheck.upsert({
    where: { promiseId },
    create: {
      promiseId,
      checkKey,
      verdict: "stands",
      readThroughAt,
      messageCount: 0,
      extractorVersion: PROMISE_CHECK_PROMPT_VERSION,
      checkedAt,
    },
    update: { checkKey, checkedAt },
  });
});

export interface PromiseOwner {
  readonly ownerMemberId: string;
  readonly organizationId: string;
}

export const promiseOwnerSubject = Effect.fn("dmExtras.promises.check.ownerSubject")(function* ({
  ownerMemberId,
  organizationId,
}: PromiseOwner) {
  const analytics = yield* AnalyticsService;

  const users = yield* userIdsOf([ownerMemberId]);

  return Option.map(HashMap.get(users, ownerMemberId), (userId) =>
    analytics.forSubject({ memberId: ownerMemberId, orgId: organizationId, userId }),
  );
});
