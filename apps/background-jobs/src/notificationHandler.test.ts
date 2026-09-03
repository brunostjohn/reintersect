import type { Scope } from "@sentry/node";
import type { Job } from "bullmq";
import { deterministicUlid } from "@reintersect/database/ulid";
import { Effect, Exit, Schema } from "effect";
import { afterEach, describe, expect, test, vi } from "vitest";
import { createNotification } from "#lib/notifications/index";
import {
  createNotificationQueueOptions,
  notificationJobDefaultOptions,
} from "#lib/notifications/jobOptions";
import { processQueuedNotificationJob } from "#notificationHandler";
import {
  AddedToCircleNotification,
  NewDirectMessageNotification,
  NewPostNotification,
  PersonMentionedInCommentNotification,
  PersonMentionedInPostNotification,
  PostActivityNotification,
  PostReplyNotification,
  PostSubReplyNotification,
} from "#notifications/index";
import { createNotificationProcessor, type NotificationQueueData } from "#services/index";

interface UndigestedNotificationForTest {
  isDigested: false;
  isJob: (jobId: string) => boolean;
  parsePayload: (payload: unknown) => Effect.Effect<unknown, unknown>;
}

interface RunnableUndigestedNotificationForTest {
  run: (payload: unknown, context: { actorId?: string }) => Effect.Effect<void, unknown, unknown>;
}

interface DigestedNotificationForTest {
  isDigested: true;
  first: {
    isJob: (jobId: string) => boolean;
    parsePayload: (payload: unknown) => Effect.Effect<unknown, unknown>;
  };
  digested: {
    isJob: (jobId: string) => boolean;
    parsePayload: (payload: unknown) => Effect.Effect<unknown, unknown>;
  };
}

const sentryMock = vi.hoisted(() => ({
  scope: {
    setContext: vi.fn(),
    setTag: vi.fn(),
  },
  captureException: vi.fn(() => "event-id"),
  continueTrace: vi.fn((_context: unknown, callback: () => Promise<void>) => callback()),
  withScope: vi.fn((callback: (scope: Pick<Scope, "setContext" | "setTag">) => void) => {
    callback(sentryMock.scope);
  }),
}));

vi.mock("@sentry/node", () => ({
  captureException: sentryMock.captureException,
  continueTrace: sentryMock.continueTrace,
  startSpan: async (_options: unknown, callback: () => Promise<void>) => await callback(),
  withScope: sentryMock.withScope,
}));

type QueuedNotificationJob = Job<NotificationQueueData>;

interface CreateQueuedNotificationJobOptions {
  attemptsMade?: number;
  notificationId?: string;
  opts?: QueuedNotificationJob["opts"];
}

const createQueuedNotificationJob = (
  name: string,
  payload: Record<string, unknown> = {},
  { attemptsMade = 0, notificationId = name, opts = {} }: CreateQueuedNotificationJobOptions = {},
) =>
  ({
    id: `${name}-bullmq-id`,
    name,
    attemptsMade,
    opts,
    data: {
      id: `${name}-data-id`,
      jobId: name,
      actorId: "actor-1",
      notificationId,
      timestamp: Date.now(),
      payload,
    },
  }) as QueuedNotificationJob;

afterEach(() => {
  sentryMock.captureException.mockClear();
  sentryMock.continueTrace.mockClear();
  sentryMock.scope.setContext.mockClear();
  sentryMock.scope.setTag.mockClear();
  sentryMock.withScope.mockClear();
});

describe("processQueuedNotificationJob", () => {
  test("fails when matched notification processing defects", async () => {
    const exit = await Effect.runPromiseExit(
      processQueuedNotificationJob(
        createQueuedNotificationJob("added-to-circle-test", {
          memberId: "member-1",
          teamId: "team-1",
        }),
      ) as Effect.Effect<void, unknown, never>,
    );

    expect(Exit.isFailure(exit)).toBe(true);
  });

  test("fails known notification jobs with invalid payloads", async () => {
    const exit = await Effect.runPromiseExit(
      processQueuedNotificationJob(
        createQueuedNotificationJob("added-to-circle-test"),
      ) as Effect.Effect<void, unknown, never>,
    );

    expect(Exit.isFailure(exit)).toBe(true);
  });

  test("does not retry unknown notification names", async () => {
    const exit = await Effect.runPromiseExit(
      processQueuedNotificationJob(
        createQueuedNotificationJob("unknown-notification-job"),
      ) as Effect.Effect<void, unknown, never>,
    );

    expect(Exit.isSuccess(exit)).toBe(true);
  });
});

describe("registered notification jobs", () => {
  test("undigested notifications skip content creation when there are no recipients", async () => {
    const create = vi.fn(() => Effect.die("notification content should not be created"));
    const notification = createNotification({
      id: "no-recipients-test",
      payload: Schema.Struct({ sourceId: Schema.String }),
      membersToNotify: Effect.fn(() => Effect.succeed([])),
      create,
    }) as unknown as RunnableUndigestedNotificationForTest;

    await expect(
      Effect.runPromise(notification.run({ sourceId: "source-1" }, {} as never) as never),
    ).resolves.toBeUndefined();
    expect(create).not.toHaveBeenCalled();
  });

  test("parses added-to-circle jobs", async () => {
    const notification = AddedToCircleNotification as unknown as UndigestedNotificationForTest;

    expect(notification.isJob("added-to-circle-member-1")).toBe(true);

    await expect(
      Effect.runPromise(notification.parsePayload({ memberId: "member-1", teamId: "team-1" })),
    ).resolves.toEqual({ memberId: "member-1", teamId: "team-1" });
  });

  test("parses new-circle-post jobs", async () => {
    const notification = NewPostNotification as unknown as UndigestedNotificationForTest;

    expect(notification.isJob("new-circle-post-post-1")).toBe(true);

    await expect(
      Effect.runPromise(
        notification.parsePayload({ excludedMemberIds: ["member-1"], postId: "post-1" }),
      ),
    ).resolves.toEqual({ excludedMemberIds: ["member-1"], postId: "post-1" });
    // Jobs enqueued before excludedMemberIds shipped decode with the empty default.
    await expect(
      Effect.runPromise(notification.parsePayload({ postId: "post-1" })),
    ).resolves.toEqual({ excludedMemberIds: [], postId: "post-1" });
  });

  test("parses new-direct-message jobs", async () => {
    const notification = NewDirectMessageNotification as unknown as UndigestedNotificationForTest;
    const payload = { messageId: "message-1" };

    expect(notification.isJob("new-direct-message-message-1")).toBe(true);
    await expect(Effect.runPromise(notification.parsePayload(payload))).resolves.toEqual(payload);
  });

  test.each([
    [PersonMentionedInPostNotification, "person-mentioned-in-post", { postId: "post-1" }],
    [
      PersonMentionedInCommentNotification,
      "person-mentioned-in-comment",
      { commentId: "comment-1" },
    ],
  ])("parses %s jobs", async (definition, id, sourcePayload) => {
    const notification = definition as unknown as UndigestedNotificationForTest;
    const payload = { ...sourcePayload, mentionedMemberId: "member-1" };

    expect(notification.isJob(`${id}-source-1`)).toBe(true);
    await expect(Effect.runPromise(notification.parsePayload(payload))).resolves.toEqual(payload);
  });

  test("parses first and digested post-reply jobs", async () => {
    const notification = PostReplyNotification as unknown as DigestedNotificationForTest;

    expect(notification.first.isJob("new-post-reply-reply-1")).toBe(true);
    expect(notification.digested.isJob("new-post-reply-digested-member-1")).toBe(true);

    await expect(
      Effect.runPromise(
        notification.first.parsePayload({ excludedMemberIds: [], replyId: "reply-1" }),
      ),
    ).resolves.toEqual({ excludedMemberIds: [], replyId: "reply-1" });
    // Jobs enqueued before excludedMemberIds shipped decode with the empty default.
    await expect(
      Effect.runPromise(notification.first.parsePayload({ replyId: "reply-1" })),
    ).resolves.toEqual({ excludedMemberIds: [], replyId: "reply-1" });
    await expect(
      Effect.runPromise(
        notification.digested.parsePayload({
          groupId: "post-1",
          memberId: "member-1",
          payload: { excludedMemberIds: [], replyId: "reply-1" },
        }),
      ),
    ).resolves.toEqual({
      groupId: "post-1",
      memberId: "member-1",
      payload: { excludedMemberIds: [], replyId: "reply-1" },
    });
  });

  test("parses first and digested post-activity jobs", async () => {
    const notification = PostActivityNotification as unknown as DigestedNotificationForTest;
    const payload = {
      eventId: deterministicUlid(1000, "activity-1"),
      excludedMemberIds: [],
      postId: "post-1",
      repliesToId: null,
      replyId: "reply-1",
      teamId: "team-1",
    };

    expect(notification.first.isJob("new-post-activity-reply-1")).toBe(true);
    expect(notification.digested.isJob("new-post-activity-digested-member-1")).toBe(true);

    await expect(Effect.runPromise(notification.first.parsePayload(payload))).resolves.toEqual(
      payload,
    );
    await expect(
      Effect.runPromise(
        notification.digested.parsePayload({
          deadlineAt: 91_000,
          groupId: "post-1",
          memberId: "member-1",
          notificationId: "notification-1",
          payload,
        }),
      ),
    ).resolves.toEqual({
      deadlineAt: 91_000,
      groupId: "post-1",
      memberId: "member-1",
      notificationId: "notification-1",
      payload,
    });
  });

  test("parses first and digested post-subreply jobs", async () => {
    const notification = PostSubReplyNotification as unknown as DigestedNotificationForTest;

    expect(notification.first.isJob("new-post-subreply-reply-1")).toBe(true);
    expect(notification.digested.isJob("new-post-subreply-digested-member-1")).toBe(true);

    await expect(
      Effect.runPromise(
        notification.first.parsePayload({
          excludedMemberIds: [],
          repliesToId: "parent-reply-1",
          replyId: "reply-1",
        }),
      ),
    ).resolves.toEqual({
      excludedMemberIds: [],
      repliesToId: "parent-reply-1",
      replyId: "reply-1",
    });
    // Jobs enqueued before excludedMemberIds shipped decode with the empty default.
    await expect(
      Effect.runPromise(
        notification.first.parsePayload({ repliesToId: "parent-reply-1", replyId: "reply-1" }),
      ),
    ).resolves.toEqual({
      excludedMemberIds: [],
      repliesToId: "parent-reply-1",
      replyId: "reply-1",
    });
    await expect(
      Effect.runPromise(
        notification.digested.parsePayload({
          groupId: "post-1-parent-reply-1",
          memberId: "member-1",
          payload: {
            excludedMemberIds: [],
            repliesToId: "parent-reply-1",
            replyId: "reply-1",
          },
        }),
      ),
    ).resolves.toEqual({
      groupId: "post-1-parent-reply-1",
      memberId: "member-1",
      payload: {
        excludedMemberIds: [],
        repliesToId: "parent-reply-1",
        replyId: "reply-1",
      },
    });
  });

  test("rejects malformed registered notification payloads", async () => {
    const addedToCircle = AddedToCircleNotification as unknown as UndigestedNotificationForTest;
    const postActivity = PostActivityNotification as unknown as DigestedNotificationForTest;
    const postSubReply = PostSubReplyNotification as unknown as DigestedNotificationForTest;

    await expect(
      Effect.runPromiseExit(addedToCircle.parsePayload({ memberId: "member-1" })),
    ).resolves.satisfies(Exit.isFailure);
    await expect(
      Effect.runPromiseExit(postSubReply.first.parsePayload({ replyId: "reply-1" })),
    ).resolves.satisfies(Exit.isFailure);
    await expect(
      Effect.runPromiseExit(postActivity.first.parsePayload({ replyId: "reply-1" })),
    ).resolves.satisfies(Exit.isFailure);
    await expect(
      Effect.runPromiseExit(
        postActivity.digested.parsePayload({
          deadlineAt: 91_000,
          groupId: "post-1",
          memberId: "member-1",
          notificationId: "notification-1",
          payload: {},
        }),
      ),
    ).resolves.satisfies(Exit.isFailure);
  });
});

describe("notificationJobDefaultOptions", () => {
  test("configures BullMQ retries with exponential backoff", () => {
    expect(notificationJobDefaultOptions.attempts).toBeGreaterThanOrEqual(3);
    expect(notificationJobDefaultOptions.backoff).toEqual({
      type: "exponential",
      delay: 1000,
    });
  });

  test("wires retry defaults into notification queue options", () => {
    const connection = { status: "ready" };

    expect(createNotificationQueueOptions(connection as never)).toEqual({
      connection,
      defaultJobOptions: notificationJobDefaultOptions,
    });
  });
});

describe("createNotificationProcessor", () => {
  test("rejects when processing fails so BullMQ can retry", async () => {
    const failure = new Error("retry me");
    const runtime = await Effect.runPromise(Effect.runtime<never>());
    const processor = createNotificationProcessor(runtime, () => Effect.fail(failure));

    await expect(processor(createQueuedNotificationJob("added-to-circle-test"))).rejects.toThrow(
      "retry me",
    );
  });

  test("resolves when processing succeeds", async () => {
    const runtime = await Effect.runPromise(Effect.runtime<never>());
    const processor = createNotificationProcessor(runtime, () => Effect.void);

    await expect(processor(createQueuedNotificationJob("added-to-circle-test"))).resolves.toBe(
      undefined,
    );
    expect(sentryMock.captureException).not.toHaveBeenCalled();
    expect(sentryMock.continueTrace).not.toHaveBeenCalled();
  });

  test("captures jobs without attempts on their first failure", async () => {
    const failure = new Error("terminal immediately");
    const runtime = await Effect.runPromise(Effect.runtime<never>());
    const processor = createNotificationProcessor(runtime, () => Effect.fail(failure));

    await expect(
      processor(createQueuedNotificationJob("added-to-circle-test", {}, { opts: {} })),
    ).rejects.toThrow("terminal immediately");

    expect(sentryMock.captureException).toHaveBeenCalledTimes(1);
  });

  test("captures first, intermediate, and terminal configured attempts", async () => {
    const failure = new Error("eventually terminal");
    const runtime = await Effect.runPromise(Effect.runtime<never>());
    const processor = createNotificationProcessor(runtime, () => Effect.fail(failure));

    for (const attemptsMade of [0, 1, 2]) {
      await expect(
        processor(
          createQueuedNotificationJob(
            "added-to-circle-test",
            {},
            { attemptsMade, opts: { attempts: 3 } },
          ),
        ),
      ).rejects.toThrow("eventually terminal");
    }

    expect(sentryMock.captureException).toHaveBeenCalledTimes(3);
    expect(sentryMock.scope.setContext.mock.calls).toEqual([
      [
        "notification_job",
        expect.objectContaining({
          attemptNumber: 1,
          maxAttempts: 3,
          isTerminalAttempt: false,
          willRetry: true,
        }),
      ],
      [
        "notification_job",
        expect.objectContaining({
          attemptNumber: 2,
          maxAttempts: 3,
          isTerminalAttempt: false,
          willRetry: true,
        }),
      ],
      [
        "notification_job",
        expect.objectContaining({
          attemptNumber: 3,
          maxAttempts: 3,
          isTerminalAttempt: true,
          willRetry: false,
        }),
      ],
    ]);
  });

  test("does not capture a successful retry after a failed attempt", async () => {
    const failure = new Error("retry once");
    const runtime = await Effect.runPromise(Effect.runtime<never>());
    const failingProcessor = createNotificationProcessor(runtime, () => Effect.fail(failure));
    const successfulProcessor = createNotificationProcessor(runtime, () => Effect.void);

    await expect(
      failingProcessor(
        createQueuedNotificationJob(
          "added-to-circle-test",
          {},
          { attemptsMade: 0, opts: { attempts: 3 } },
        ),
      ),
    ).rejects.toThrow("retry once");
    await expect(
      successfulProcessor(
        createQueuedNotificationJob(
          "added-to-circle-test",
          {},
          { attemptsMade: 1, opts: { attempts: 3 } },
        ),
      ),
    ).resolves.toBeUndefined();

    expect(sentryMock.captureException).toHaveBeenCalledTimes(1);
  });

  test("preserves the original job failure when Sentry capture throws", async () => {
    const failure = new Error("original job failure");
    const runtime = await Effect.runPromise(Effect.runtime<never>());
    const processor = createNotificationProcessor(runtime, () => Effect.fail(failure));
    sentryMock.captureException.mockImplementationOnce(() => {
      throw new Error("Sentry unavailable");
    });

    await expect(processor(createQueuedNotificationJob("added-to-circle-test"))).rejects.toThrow(
      "original job failure",
    );
  });

  test("adds stable notification and digest context without tagging the instance job name", async () => {
    const failure = new Error("digest failed");
    const runtime = await Effect.runPromise(Effect.runtime<never>());
    const processor = createNotificationProcessor(runtime, () => Effect.fail(failure));

    await expect(
      processor(
        createQueuedNotificationJob(
          "new-post-reply-digested-member-1",
          { groupId: "post-1", memberId: "member-1" },
          { notificationId: "new-post-reply-digested" },
        ),
      ),
    ).rejects.toThrow("digest failed");

    expect(sentryMock.scope.setTag).toHaveBeenCalledWith(
      "notification.type",
      "new-post-reply-digested",
    );
    expect(sentryMock.scope.setTag).not.toHaveBeenCalledWith(
      "notification.type",
      "new-post-reply-digested-member-1",
    );
    expect(sentryMock.scope.setContext).toHaveBeenCalledWith(
      "notification_job",
      expect.objectContaining({
        digestGroupId: "post-1",
        name: "new-post-reply-digested-member-1",
        notificationId: "new-post-reply-digested",
      }),
    );
  });
});
