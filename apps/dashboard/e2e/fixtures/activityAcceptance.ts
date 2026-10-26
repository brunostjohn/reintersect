import type { ActivitySubjectKind } from "@reintersect/effect/schema";
import type {
  ActivitySeedLine,
  ActivitySeedReply,
  ActivitySeedRequest,
} from "$e2e/fixtures/activitySeedRunner";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { createInterface } from "node:readline";
import { fileURLToPath } from "node:url";
import { createId } from "@paralleldrive/cuid2";
import { expect, type Locator, type Page } from "@playwright/test";
import { ReintersectAppManifestSchema } from "@reintersect/api/apps";
import { PrismaService } from "@reintersect/database";
import { activitySubjectKey } from "@reintersect/effect/schema";
import { appAccessDigest, appAccessGrants, appManifestHash } from "@reintersect/effect/services";
import { Effect, Schema } from "effect";
import { activityRow, activitySurface } from "$e2e/fixtures/activity";
import { createChatMessages, type SeededChatMessage } from "$e2e/fixtures/circleChatMessageSeed";
import { type ChatConversation, createChatConversation } from "$e2e/fixtures/circleChatSeed";
import { waitForAppStartup } from "$e2e/fixtures/circleSurface";
import { type TestCircle, TestRuntime } from "$e2e/fixtures/db";
import { testUserCircleTest } from "$e2e/fixtures/identity";
import { shortId } from "$e2e/fixtures/shortId";

const RECORD_TIMEOUT_MS = 30_000;

const JOB_PACED_TIMEOUT_MS = 150_000;

const SURFACE_TIMEOUT_MS = 30_000;

interface AddedToCircleOptions {
  circleId: string;
  memberId: string;
  actorId: string;
}

interface MentionedOptions {
  messageId: string;
  memberId: string;
  actorId: string;
}

interface PublishRequestedOptions {
  requestId: string;
  actorId: string;
}

interface CircleMemberOptions {
  circleId: string;
  memberId: string;
}

const BUN = fileURLToPath(new URL("../../../../node_modules/.bin/bun", import.meta.url));

const SEED_RUNNER = fileURLToPath(new URL("activitySeedRunner.ts", import.meta.url));

const SEED_TIMEOUT_MS = 60_000;

const SEED_RUNNER_START_TIMEOUT_MS = 180_000;

type RunSeed = (request: ActivitySeedRequest) => Promise<void>;

interface PendingSeed {
  readonly tag: ActivitySeedRequest["_tag"];
  readonly startedAt: number;
  readonly settle: (error: Error | null) => void;
}

const startSeedRunner = async () => {
  const child = spawn(BUN, [SEED_RUNNER], { env: process.env, stdio: ["pipe", "pipe", "inherit"] });
  const lines = createInterface({ input: child.stdout });
  const pending = new Map<string, PendingSeed>();
  const ready = once(lines, "line");
  const failAll = (reason: string) => {
    for (const [id, seed] of pending) {
      pending.delete(id);
      seed.settle(new Error(`Activity seed ${seed.tag} ${reason}`));
    }
  };

  child.on("exit", (code, signal) => failAll(`lost its runner (code ${code}, signal ${signal})`));
  await ready;
  lines.on("line", (line) => {
    const { id, error }: ActivitySeedReply = JSON.parse(line);
    const seed = pending.get(id);

    pending.delete(id);
    seed?.settle(
      error === null
        ? null
        : new Error(
            `Activity seed ${seed.tag} failed after ${Date.now() - seed.startedAt}ms\n${error}`,
          ),
    );
  });

  const run: RunSeed = (request) =>
    new Promise((resolve, reject) => {
      const id = createId();
      const startedAt = Date.now();
      const timer = setTimeout(() => {
        pending.delete(id);
        reject(new Error(`Activity seed ${request._tag} got no reply in ${SEED_TIMEOUT_MS}ms`));
      }, SEED_TIMEOUT_MS);

      pending.set(id, {
        tag: request._tag,
        startedAt,
        settle: (error) => {
          clearTimeout(timer);
          if (error === null) resolve();
          else reject(error);
        },
      });
      child.stdin.write(`${JSON.stringify({ id, request } satisfies ActivitySeedLine)}\n`);
    });

  const stop = async () => {
    const exited = once(child, "exit");

    child.stdin.end();
    await exited;
  };

  return { run, stop };
};

const makeActivityJobs = (runSeed: RunSeed) => ({
  addedToCircle: (options: AddedToCircleOptions) =>
    runSeed({ _tag: "addedToCircle", ...options, key: createId() }),
  mentioned: (options: MentionedOptions) =>
    runSeed({ _tag: "mentioned", ...options, key: createId() }),
  followUpDue: (followUpId: string) =>
    runSeed({ _tag: "followUpDue", followUpId, key: createId() }),
  publishRequested: (options: PublishRequestedOptions) =>
    runSeed({ _tag: "publishRequested", ...options, key: createId() }),
  removeNotifications: (deleteKey: string) => runSeed({ _tag: "removeNotifications", deleteKey }),
  revokeCircleMember: (options: CircleMemberOptions) =>
    runSeed({ _tag: "revokeCircleMember", ...options, revokedAt: Date.now() }),
});

export type ActivityJobs = ReturnType<typeof makeActivityJobs>;

export const activityAcceptanceTest = testUserCircleTest.extend<
  { jobPacedTimeout: undefined },
  { activityJobs: ActivityJobs }
>({
  jobPacedTimeout: [
    // biome-ignore lint/correctness/noEmptyPattern: Playwright fixture with no dependencies
    async ({}, use, testInfo) => {
      testInfo.setTimeout(Math.max(testInfo.timeout, JOB_PACED_TIMEOUT_MS));
      await use(undefined);
    },
    { auto: true },
  ],
  activityJobs: [
    // biome-ignore lint/correctness/noEmptyPattern: Playwright fixture with no dependencies
    async ({}, use) => {
      const runner = await startSeedRunner();

      await use(makeActivityJobs(runner.run));
      await runner.stop();
    },
    { scope: "worker", timeout: SEED_RUNNER_START_TIMEOUT_MS },
  ],
});

export interface ActivityRowRef {
  memberId: string;
  subjectKind: ActivitySubjectKind;
  subjectId: string;
}

const findRecordedRow = ({ memberId, subjectKind, subjectId }: ActivityRowRef) =>
  Effect.gen(function* () {
    const db = yield* PrismaService;

    return yield* db.activityItem.findUnique({
      where: {
        memberId_subjectKey: { memberId, subjectKey: activitySubjectKey(subjectKind, subjectId) },
      },
      select: { id: true, subjectKey: true },
    });
  }).pipe(TestRuntime.runPromise);

export const waitForRecordedRow = async (ref: ActivityRowRef) => {
  await expect
    .poll(() => findRecordedRow(ref), {
      message: "the worker records the signal as an Activity row",
      timeout: RECORD_TIMEOUT_MS,
    })
    .not.toBeNull();

  const row = await findRecordedRow(ref);

  if (row === null) throw new Error("Expected the recorded Activity row");

  return row;
};

export const activityRowState = (id: string) =>
  Effect.gen(function* () {
    const db = yield* PrismaService;

    return yield* db.activityItem.findUniqueOrThrow({
      where: { id },
      select: {
        unread: true,
        hasOpenRequest: true,
        deletedAt: true,
        snoozedUntil: true,
        unavailableAt: true,
        lastRepliedKey: true,
      },
    });
  }).pipe(TestRuntime.runPromise);

interface MemberNotificationsOptions {
  memberId: string;
  notificationType: string;
}

export const memberNotifications = ({ memberId, notificationType }: MemberNotificationsOptions) =>
  Effect.gen(function* () {
    const db = yield* PrismaService;

    return yield* db.notification.findMany({
      where: { memberId, notificationType },
      select: { id: true, deleteKeys: true },
    });
  }).pipe(TestRuntime.runPromise);

export const markNotificationsRead = (ids: readonly string[]) =>
  Effect.gen(function* () {
    const db = yield* PrismaService;

    yield* db.notification.updateMany({
      where: { id: { in: [...ids] } },
      data: { isRead: true, readAt: new Date() },
    });
  }).pipe(TestRuntime.runPromise);

export const removeCircleMembership = ({ circleId, memberId }: CircleMemberOptions) =>
  Effect.gen(function* () {
    const db = yield* PrismaService;

    yield* db.teamMember.deleteMany({ where: { teamId: circleId, memberId } });
  }).pipe(TestRuntime.runPromise);

export const promoteToAdmin = (memberId: string) =>
  Effect.gen(function* () {
    const db = yield* PrismaService;

    yield* db.member.update({ where: { id: memberId }, data: { role: "admin" } });
  }).pipe(TestRuntime.runPromise);

interface SeedConversationMessageOptions {
  authorMemberId: string;
  circle: Pick<TestCircle, "id" | "slug">;
  conversation?: ChatConversation;
  text?: string;
}

export interface SeededConversationMessage {
  conversation: ChatConversation;
  message: SeededChatMessage;
}

export const seedConversationMessage = async ({
  authorMemberId,
  circle,
  conversation,
  text = `Can you take a look at this ${shortId()}?`,
}: SeedConversationMessageOptions): Promise<SeededConversationMessage> => {
  const target =
    conversation ??
    (await createChatConversation({
      authorMemberId,
      circle,
      title: `Launch review ${shortId()}`,
    }));
  const [message] = await createChatMessages({
    circle,
    messages: [{ authorMemberId, conversation: target, text }],
  });

  if (message === undefined) throw new Error("Expected the seeded conversation message");

  return { conversation: target, message };
};

interface SeedMentionRowOptions extends SeedConversationMessageOptions {
  jobs: ActivityJobs;
  memberId: string;
}

export const seedMentionRow = async ({ jobs, memberId, ...source }: SeedMentionRowOptions) => {
  const seeded = await seedConversationMessage(source);

  await jobs.mentioned({
    messageId: seeded.message.id,
    memberId,
    actorId: source.authorMemberId,
  });

  const row = await waitForRecordedRow({
    memberId,
    subjectKind: "conversation",
    subjectId: seeded.conversation.id,
  });

  return { ...seeded, row };
};

const PUBLISH_SCOPES = ["conversations:read", "replies:write"];

interface SeedPublishRequestOptions {
  organizationId: string;
  requesterMemberId: string;
}

export const seedAppPublishRequest = ({
  organizationId,
  requesterMemberId,
}: SeedPublishRequestOptions) =>
  Effect.gen(function* () {
    const db = yield* PrismaService;

    const slug = `e2e-app-${shortId()}`.toLowerCase();
    const name = `Launchpad ${shortId()}`;
    const manifest = yield* Schema.decodeUnknown(ReintersectAppManifestSchema)({
      schemaVersion: 1,
      name,
      slug,
      hosting: "reintersect",
      scopes: PUBLISH_SCOPES,
      egressHosts: [],
      domains: [],
      env: [],
      blocks: [],
      references: [],
      messageActions: [],
      events: [],
    });
    const encoded = yield* Schema.encode(ReintersectAppManifestSchema)(manifest);
    const app = yield* db.app.create({
      data: {
        id: createId(),
        slug,
        name,
        organizationId,
        ownerMemberId: requesterMemberId,
        hosting: "Hosted",
        clientId: `rac_${createId()}`,
      },
    });
    const version = yield* db.appVersion.create({
      data: {
        id: createId(),
        appId: app.id,
        number: 1,
        manifest: encoded,
        manifestHash: appManifestHash(encoded),
        accessDigest: appAccessDigest(appAccessGrants(manifest)),
        createdVia: "Member",
      },
    });
    const request = yield* db.appPublishRequest.create({
      data: {
        id: createId(),
        appId: app.id,
        versionId: version.id,
        organizationId,
        requestedByMemberId: requesterMemberId,
      },
    });
    const subjectKey = activitySubjectKey("appPublishRequest", request.id);

    return {
      appName: name,
      id: request.id,
      deleteRequest: () =>
        Effect.gen(function* () {
          yield* db.activityItem.deleteMany({ where: { subjectKey } });
          yield* db.appPublishRequest.deleteMany({ where: { id: request.id } });
          yield* db.appVersion.deleteMany({ where: { id: version.id } });
          yield* db.app.deleteMany({ where: { id: app.id } });
        }).pipe(TestRuntime.runPromise),
    };
  }).pipe(TestRuntime.runPromise);

export const openActivityAt = async (page: Page, path = "/activity") => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto(path, { waitUntil: "load" });
  await expect(activitySurface(page)).toBeVisible({ timeout: SURFACE_TIMEOUT_MS });
  await waitForAppStartup(page);
};

export const listedRow = (page: Page, id: string) => activityRow(page, id);

export const rowNeedsYou = (row: Locator) => row.locator("[data-row-needs-you]");

export const rowUnreadTitle = (row: Locator) => row.locator("[data-row-title][data-unread]");

interface RowMenuItemOptions {
  page: Page;
  row: Locator;
  name: string;
}

export const rowMenuItem = async ({ page, row, name }: RowMenuItemOptions) => {
  await row.click({ button: "right" });

  const item = page.getByRole("menuitem", { name, exact: true });

  await expect(item).toBeVisible();

  return item;
};

export const paneAction = (page: Page, name: string) =>
  activitySurface(page)
    .locator("[data-activity-actions]:visible:not([inert] [data-activity-actions])")
    .getByRole("button", { name, exact: true });

export const bulkMenuItem = async (page: Page, name: string) => {
  await activitySurface(page)
    .getByRole("button", { name: "More Activity actions", exact: true })
    .click();

  const item = page.getByRole("menuitem", { name, exact: true });

  await expect(item).toBeVisible();

  return item;
};

export const undoLine = (page: Page, label: string) =>
  activitySurface(page)
    .getByRole("status")
    .filter({ hasText: label })
    .filter({ has: page.getByRole("button", { name: "Undo", exact: true }) });

export const undoButton = (page: Page, label: string) =>
  undoLine(page, label).getByRole("button", { name: "Undo", exact: true });

export const removedNote = (page: Page) => activitySurface(page).locator("[data-activity-removed]");

export const unavailableState = (page: Page) =>
  activitySurface(page).locator("[data-activity-unavailable]:visible");

export const selectedItemParam = (page: Page) => new URL(page.url()).searchParams.get("item");
