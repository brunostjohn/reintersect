import type { AppInvocationAnswer } from "./types";
import {
  REINTERSECT_APP_INVOCATION_UPDATE_MAX_AGE,
  REINTERSECT_APP_INVOCATION_UPDATE_WINDOW,
} from "@reintersect/api/apps";
import { PrismaService } from "@reintersect/database";
import { Prisma } from "@reintersect/database/generatedClient";
import { Duration, Effect } from "effect";
import { APP_PRIVATE_ANSWER_TTL } from "#services/apps/delivery/constants";
import { currentDate, later } from "./clock";
import {
  AppInvocationClosedError,
  AppInvocationExpiredError,
  AppInvocationNotFoundError,
  AppInvocationPendingError,
} from "./errors";
import { hashAppInvocationToken } from "./tokens";

interface UpdateWindowOptions {
  readonly now: Date;
  readonly respondBy: Date;
  readonly createdAt: Date;
  readonly blockOnly: boolean;
}

const textWindowStart = (now: Date) =>
  new Date(now.getTime() - Duration.toMillis(REINTERSECT_APP_INVOCATION_UPDATE_MAX_AGE));

const updateWindowOpen = ({ now, respondBy, createdAt, blockOnly }: UpdateWindowOptions) =>
  respondBy > now && (blockOnly || createdAt > textWindowStart(now));

export interface FindAnsweredAppInvocationOptions {
  readonly token: string;
  readonly blockOnly: boolean;
}

export const findAnsweredAppInvocationByToken = Effect.fn("appInvocations.findAnsweredByToken")(
  function* ({ token, blockOnly }: FindAnsweredAppInvocationOptions) {
    const db = yield* PrismaService;

    const now = yield* currentDate;
    const found = yield* db.appInvocationToken.findUnique({
      where: { tokenHash: hashAppInvocationToken(token) },
      select: {
        invocationId: true,
        respondBy: true,
        invocation: { select: { status: true, createdAt: true } },
      },
    });

    if (found === null) return yield* new AppInvocationExpiredError();

    const { invocationId, respondBy, invocation } = found;

    if (invocation.status === "Running" && respondBy > now) {
      return yield* new AppInvocationPendingError({ invocationId });
    }
    if (invocation.status !== "Answered") {
      return yield* new AppInvocationNotFoundError({ invocationId });
    }
    if (!updateWindowOpen({ now, respondBy, createdAt: invocation.createdAt, blockOnly })) {
      return yield* new AppInvocationClosedError({ invocationId });
    }

    return invocationId;
  },
);

export interface LockOpenAppInvocationOptions {
  readonly invocationId: string;
  readonly blockOnly: boolean;
}

export const lockOpenAppInvocation = Effect.fn("appInvocations.lockOpen")(function* ({
  invocationId,
  blockOnly,
}: LockOpenAppInvocationOptions) {
  const db = yield* PrismaService;

  yield* db.$queryRaw(
    Prisma.sql`SELECT "invocationId" FROM "AppInvocationToken" WHERE "invocationId" = ${invocationId} FOR UPDATE`,
  );

  const now = yield* currentDate;
  const open = yield* db.appInvocationToken.count({
    where: {
      invocationId,
      respondBy: { gt: now },
      ...(blockOnly ? {} : { invocation: { createdAt: { gt: textWindowStart(now) } } }),
    },
  });

  if (open === 0) return yield* new AppInvocationClosedError({ invocationId });
});

export const slideAppInvocationWindow = Effect.fn("appInvocations.slideWindow")(function* (
  invocationId: string,
) {
  const db = yield* PrismaService;

  const respondBy = yield* later(REINTERSECT_APP_INVOCATION_UPDATE_WINDOW);

  yield* db.appInvocationToken.updateMany({ where: { invocationId }, data: { respondBy } });
});

export const closeAppInvocationUpdates = Effect.fn("appInvocations.closeUpdates")(function* (
  invocationId: string,
) {
  const db = yield* PrismaService;

  const now = yield* currentDate;

  yield* db.appInvocationToken.updateMany({
    where: { invocationId, respondBy: { gt: now } },
    data: { respondBy: now },
  });
});

export interface RecordAppInvocationUpdateOptions {
  readonly invocationId: string;
  readonly runnerSees: boolean;
  readonly notice: AppInvocationAnswer["notice"];
  readonly result: Pick<
    Prisma.AppInvocationUncheckedUpdateInput,
    "resultCommentId" | "resultMessageId" | "privateContent"
  >;
}

export const recordAppInvocationUpdate = Effect.fn("appInvocations.recordUpdate")(function* ({
  invocationId,
  runnerSees,
  notice,
  result,
}: RecordAppInvocationUpdateOptions) {
  const db = yield* PrismaService;

  const expiresAt = runnerSees ? yield* later(APP_PRIVATE_ANSWER_TTL) : null;

  yield* db.appInvocation.update({
    where: { id: invocationId },
    data: {
      ...result,
      expiresAt,
      ...(notice === undefined ? {} : { notice: { tone: notice.tone, text: notice.text } }),
    },
  });
});
