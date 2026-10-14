import type { Page } from "@playwright/test";
import { expect } from "@playwright/test";
import { PrismaService } from "@reintersect/database";
import { Duration, Effect, Schema } from "effect";
import { shortId } from "$e2e/fixtures";
import { createChatConversation, setChatConversationCard } from "$e2e/fixtures/circleChatSeed";
import { TestRuntime } from "$e2e/fixtures/db";
import { homeLine, homeSince, openHome } from "$e2e/fixtures/home";
import { testUserCircleTest as test } from "$e2e/fixtures/identity";

const SNAPSHOTS_KEY = "__E2E_HOME_SINCE_SNAPSHOTS__";
const LAST_LOOKED = Duration.hours(1);
const STABLE_WINDOW_MS = 5000;
const SAMPLE_INTERVAL_MS = 250;

interface SeedLastVisitOptions {
  memberId: string;
  lookedAgo: Duration.Duration;
}

const seedLastVisit = ({ memberId, lookedAgo }: SeedLastVisitOptions) =>
  Effect.gen(function* () {
    const db = yield* PrismaService;

    const now = Date.now();
    const visit = {
      lastActiveAt: new Date(now),
      awayStartedAt: null,
      awayEndedAt: null,
      homeLookedAt: new Date(now - Duration.toMillis(lookedAgo)),
      homeSinceAt: new Date(now - Duration.toMillis(lookedAgo) * 2),
      caughtUpAt: null,
    };

    yield* db.memberActivityState.upsert({
      where: { memberId },
      create: { memberId, ...visit },
      update: visit,
    });
  }).pipe(TestRuntime.runPromise);

const latestStatusChangeId = (postId: string) =>
  Effect.gen(function* () {
    const db = yield* PrismaService;

    const change = yield* db.conversationStatusChange.findFirstOrThrow({
      where: { postId },
      orderBy: { createdAt: "desc" },
      select: { id: true },
    });

    return change.id;
  }).pipe(TestRuntime.runPromise);

const recordSinceSnapshots = (page: Page) =>
  page.addInitScript((key) => {
    const snapshots: string[] = [];
    const record = (snapshot: string) => {
      if (snapshots.at(-1) !== snapshot) snapshots.push(snapshot);
    };
    const read = () => {
      const since = document.querySelector("[data-home-since]");

      if (since === null) {
        if (snapshots.length > 0) record("absent");
        return;
      }

      const ids = Array.from(since.querySelectorAll("[data-home-line]"), (line) =>
        line.getAttribute("data-home-line"),
      );

      record(`${since.getAttribute("data-home-since")}:${ids.join(",")}`);
    };

    Object.assign(window, { [key]: snapshots });
    new MutationObserver(read).observe(document, {
      attributes: true,
      attributeFilter: ["data-home-since", "data-home-line"],
      childList: true,
      subtree: true,
    });
  }, SNAPSHOTS_KEY);

const SinceSnapshotsSchema = Schema.Array(Schema.String);

const sinceSnapshots = async (page: Page) =>
  Schema.decodeUnknownSync(SinceSnapshotsSchema)(
    await page.evaluate((key) => Reflect.get(window, key), SNAPSHOTS_KEY),
  );

test.describe("Home since you last looked", () => {
  test("the lines that first paint are the lines that stay, with no swap after arrival", async ({
    testUser,
    testUserCircle,
    testUserPage,
    workspaceActors,
  }) => {
    const changedAt = Date.now();
    const earlier = await createChatConversation({
      authorMemberId: workspaceActors.admin.memberId,
      circle: testUserCircle,
      title: `Pricing page copy ${shortId()}`,
    });
    const later = await createChatConversation({
      authorMemberId: workspaceActors.admin.memberId,
      circle: testUserCircle,
      title: `Launch checklist ${shortId()}`,
    });

    await setChatConversationCard({
      card: { phase: "agreed", agreedStatement: "Ship it", changedAt: new Date(changedAt - 1000) },
      circle: testUserCircle,
      conversation: earlier,
    });
    await setChatConversationCard({
      card: { phase: "doing", changedAt: new Date(changedAt) },
      circle: testUserCircle,
      conversation: later,
    });

    const earlierLineId = await latestStatusChangeId(earlier.id);
    const laterLineId = await latestStatusChangeId(later.id);
    const firstPaint = new RegExp(`^lines:${laterLineId},${earlierLineId}(,[^,]+)?$`);

    await seedLastVisit({ memberId: testUser.memberId, lookedAgo: LAST_LOOKED });
    await testUserPage.emulateMedia({ reducedMotion: "reduce" });
    await recordSinceSnapshots(testUserPage);
    await openHome(testUserPage);

    await expect(homeSince(testUserPage)).toHaveAttribute("data-home-since", "lines");
    await expect(homeLine(testUserPage, laterLineId)).toContainText(later.title);
    await expect(homeLine(testUserPage, earlierLineId)).toContainText(earlier.title);

    const startedAt = Date.now();

    await expect
      .poll(
        async () => ({
          held: Date.now() - startedAt >= STABLE_WINDOW_MS,
          snapshots: await sinceSnapshots(testUserPage),
        }),
        {
          intervals: [SAMPLE_INTERVAL_MS],
          message: "Since you last looked renders one set of lines and never swaps it",
          timeout: STABLE_WINDOW_MS * 3,
        },
      )
      .toEqual({ held: true, snapshots: [expect.stringMatching(firstPaint)] });
  });
});
