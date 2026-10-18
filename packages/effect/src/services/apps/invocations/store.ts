import type { AppInvocationVisibility, Prisma } from "@reintersect/database/generatedClient";
import type { AppInvocationAnswer } from "./types";
import { PrismaService } from "@reintersect/database";
import { Effect } from "effect";
import {
  APP_INVOCATION_RESPOND_WINDOW,
  APP_PRIVATE_ANSWER_TTL,
} from "#services/apps/delivery/constants";
import { currentDate, later } from "./clock";
import { AppInvocationExpiredError, AppInvocationNotFoundError } from "./errors";
import { hashAppInvocationToken } from "./tokens";
import { slideAppInvocationWindow } from "./updates";

const OPEN_STATUSES = ["Running", "Deferred"] as const;

export interface CreateAppInvocationOptions {
  readonly data: Omit<Prisma.AppInvocationUncheckedCreateInput, "status" | "token" | "createdAt">;
  readonly tokenHash: string;
}

export const createAppInvocation = Effect.fn("appInvocations.create")(function* ({
  data,
  tokenHash,
}: CreateAppInvocationOptions) {
  const db = yield* PrismaService;

  const createdAt = yield* currentDate;
  const respondBy = yield* later(APP_INVOCATION_RESPOND_WINDOW);

  return yield* db.appInvocation.create({
    data: {
      ...data,
      status: "Running",
      createdAt,
      token: { create: { tokenHash, respondBy } },
    },
    select: { id: true },
  });
});

export interface IssueAppInvocationTokenOptions {
  readonly invocationId: string;
  readonly tokenHash: string;
}

export const issueAppInvocationToken = Effect.fn("appInvocations.issueToken")(function* ({
  invocationId,
  tokenHash,
}: IssueAppInvocationTokenOptions) {
  const db = yield* PrismaService;

  const respondBy = yield* later(APP_INVOCATION_RESPOND_WINDOW);

  yield* db.appInvocationToken.create({ data: { invocationId, tokenHash, respondBy } });
});

export interface DeferAppInvocationOptions {
  readonly invocationId: string;
  readonly visibility: AppInvocationVisibility;
}

export const deferAppInvocation = Effect.fn("appInvocations.defer")(function* ({
  invocationId,
  visibility,
}: DeferAppInvocationOptions) {
  const db = yield* PrismaService;

  const token = yield* db.appInvocationToken.findUnique({
    where: { invocationId },
    select: { respondBy: true },
  });

  yield* db.appInvocation.updateMany({
    where: { id: invocationId, status: "Running" },
    data: { status: "Deferred", visibility, expiresAt: token?.respondBy ?? null },
  });
});

export const findAppInvocationByToken = Effect.fn("appInvocations.findByToken")(function* (
  token: string,
) {
  const db = yield* PrismaService;

  const now = yield* currentDate;
  const found = yield* db.appInvocationToken.findFirst({
    where: {
      tokenHash: hashAppInvocationToken(token),
      respondBy: { gt: now },
      invocation: { status: { in: [...OPEN_STATUSES] } },
    },
    select: { invocationId: true },
  });

  if (found === null) return yield* new AppInvocationExpiredError();

  return found.invocationId;
});

export const claimAppInvocation = Effect.fn("appInvocations.claim")(function* (
  invocationId: string,
) {
  const db = yield* PrismaService;

  const answeredAt = yield* currentDate;
  const claimed = yield* db.appInvocation.updateMany({
    where: { id: invocationId, status: { in: [...OPEN_STATUSES] } },
    data: { status: "Answered", visibility: null, answeredAt, expiresAt: null },
  });

  if (claimed.count === 0) return yield* new AppInvocationNotFoundError({ invocationId });

  yield* slideAppInvocationWindow(invocationId);
});

export interface FailAppInvocationOptions {
  readonly invocationId: string;
  readonly reason: string;
  readonly message: string | null;
}

export const failAppInvocation = Effect.fn("appInvocations.fail")(function* ({
  invocationId,
  reason,
  message,
}: FailAppInvocationOptions) {
  const db = yield* PrismaService;

  const answeredAt = yield* currentDate;

  const failed = yield* db.appInvocation.updateMany({
    where: { id: invocationId, status: { in: [...OPEN_STATUSES] } },
    data: {
      status: "Failed",
      visibility: null,
      failureReason: reason,
      failureMessage: message,
      answeredAt,
      expiresAt: null,
    },
  });

  const ended = failed.count > 0;

  yield* db.appInvocationToken
    .deleteMany({ where: { invocationId } })
    .pipe(Effect.when(() => ended));

  return ended;
});

export interface RecordAppInvocationAnswerOptions {
  readonly invocationId: string;
  readonly visibility: AppInvocationVisibility;
  readonly notice: AppInvocationAnswer["notice"];
  readonly result: Pick<
    Prisma.AppInvocationUncheckedUpdateInput,
    "resultCommentId" | "resultMessageId" | "privateContent"
  >;
}

export const recordAppInvocationAnswer = Effect.fn("appInvocations.recordAnswer")(function* ({
  invocationId,
  visibility,
  notice,
  result,
}: RecordAppInvocationAnswerOptions) {
  const db = yield* PrismaService;

  const runnerSees = visibility === "Private" || notice !== undefined;
  const expiresAt = runnerSees ? yield* later(APP_PRIVATE_ANSWER_TTL) : null;

  yield* db.appInvocation.update({
    where: { id: invocationId },
    data: {
      ...result,
      visibility,
      expiresAt,
      ...(notice === undefined ? {} : { notice: { tone: notice.tone, text: notice.text } }),
    },
  });
});
