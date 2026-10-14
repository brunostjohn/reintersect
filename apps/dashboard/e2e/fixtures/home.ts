import type { MemberBriefStatus } from "@reintersect/database/generatedClient";
import { createId } from "@paralleldrive/cuid2";
import { expect, type Locator, type Page } from "@playwright/test";
import { PrismaService } from "@reintersect/database";
import {
  type ActivitySubjectKind,
  type HomeBriefAgentKind,
  type HomeBriefSection,
  HomeBriefSentencesSchema,
} from "@reintersect/effect/schema";
import { Array, Duration, Effect, Schema } from "effect";
import { waitForAppStartup } from "$e2e/fixtures/circleSurface";
import { TestRuntime } from "$e2e/fixtures/db";

const DEFAULT_AWAY = Duration.hours(10);
const AWAY_ENDED_AGO = Duration.minutes(1);

export interface BriefLineSeed {
  text: string;
  agentKind?: HomeBriefAgentKind;
  circleId?: string;
  messageIds?: readonly string[];
  participantIds?: readonly string[];
  section?: HomeBriefSection;
  subjectId?: string;
  subjectKind?: ActivitySubjectKind;
  sure?: boolean;
}

interface CreateMemberBriefOptions {
  memberId: string;
  lines: readonly BriefLineSeed[];
  awayFor?: Duration.Duration;
  status?: MemberBriefStatus;
}

export const createMemberBrief = async ({
  memberId,
  lines,
  awayFor = DEFAULT_AWAY,
  status = "ready",
}: CreateMemberBriefOptions) =>
  Effect.gen(function* () {
    const db = yield* PrismaService;

    const now = Date.now();
    const windowEndedAt = new Date(now - Duration.toMillis(AWAY_ENDED_AGO));
    const windowStartedAt = new Date(windowEndedAt.getTime() - Duration.toMillis(awayFor));
    const sentences = Array.map(lines, (line) => ({
      id: createId(),
      section: line.section ?? "moved",
      text: line.text,
      sure: line.sure ?? true,
      citations:
        line.subjectId === undefined
          ? []
          : [
              {
                kind: line.subjectKind ?? "conversation",
                id: line.subjectId,
                messageId: line.messageIds?.at(-1) ?? null,
                circleId: line.circleId ?? null,
              },
            ],
      participantIds: [...(line.participantIds ?? [])],
      messageCount: line.messageIds?.length ?? 0,
      messageIds: [...(line.messageIds ?? [])],
      agentKind: line.agentKind ?? null,
    }));
    const away = {
      lastActiveAt: new Date(now),
      awayStartedAt: windowStartedAt,
      awayEndedAt: windowEndedAt,
      caughtUpAt: null,
    };

    yield* db.memberActivityState.upsert({
      where: { memberId },
      create: { memberId, ...away },
      update: away,
    });

    const encodedSentences = yield* Schema.encode(HomeBriefSentencesSchema)(
      status === "ready" ? sentences : [],
    );
    const brief = yield* db.memberBrief.create({
      data: {
        id: createId(),
        memberId,
        windowStartedAt,
        windowEndedAt,
        status,
        sentences: encodedSentences,
      },
    });

    return {
      deleteBrief: () =>
        db.memberBrief.deleteMany({ where: { id: brief.id } }).pipe(TestRuntime.runPromise),
      id: brief.id,
      lineIds: Array.map(sentences, ({ id }) => id),
      windowEndedAt,
      windowStartedAt,
    };
  }).pipe(TestRuntime.runPromise);

export const homeRoot = (page: Page) => page.locator("[data-home-v2]");

export const openHome = async (page: Page) => {
  await page.goto("/", { waitUntil: "load" });
  await expect(homeRoot(page)).toHaveAttribute("data-home-v2", "ready", { timeout: 30_000 });
  await waitForAppStartup(page);
};

export const homeBrief = (page: Page) => homeRoot(page).locator("[data-home-brief]");

export const homeLines = (scope: Locator) => scope.locator("[data-home-line]");

export const homeLine = (page: Page, lineId: string) =>
  homeRoot(page).locator(`[data-home-line="${lineId}"]`);

export const homeLineText = (line: Locator) => line.locator("[data-line-text]");

export const homeLineCircle = (line: Locator) => line.locator("[data-line-circle]");

export const homeLineSources = (page: Page, lineId: string) =>
  homeRoot(page).locator(`[data-home-sources="${lineId}"]`);

export const homeSince = (page: Page) => homeRoot(page).locator("[data-home-since]");

export const homeNeedsYou = (page: Page) => homeRoot(page).locator("[data-home-needs-you]");

export const homeRiver = (page: Page, group: "now" | "earlier") =>
  homeRoot(page).locator(`[data-home-river="${group}"]`);

export const homeRiverRow = (page: Page, activityItemId: string) =>
  homeRoot(page).locator(`[data-home-river] [data-activity-row="${activityItemId}"]`);

export const homeAround = (page: Page) => homeRoot(page).locator("[data-home-around]");
