import type { TeamVisibility } from "@reintersect/database";
import type { TeamKind } from "@reintersect/database/generatedClient";
import { expect } from "@playwright/test";
import { PrismaService } from "@reintersect/database";
import { Effect } from "effect";
import { awaitServerMutations, makeCircleThroughUI, test } from "$e2e/fixtures";
import { circleChatShell } from "$e2e/fixtures/circleSurface";
import { TestRuntime } from "$e2e/fixtures/db";

interface CreatedCircle {
  kind: TeamKind;
  visibility: TeamVisibility;
}

interface CircleSlugOptions {
  organizationId: string;
  slug: string;
}

const circleBySlug = ({ organizationId, slug }: CircleSlugOptions) =>
  Effect.gen(function* () {
    const db = yield* PrismaService;

    return yield* db.team.findFirstOrThrow({
      where: { orgId: organizationId, slug },
      select: { kind: true, visibility: true },
    });
  }).pipe(TestRuntime.runPromise);

const deleteCircleBySlug = ({ organizationId, slug }: CircleSlugOptions) =>
  Effect.gen(function* () {
    const db = yield* PrismaService;

    yield* db.team.deleteMany({ where: { orgId: organizationId, slug } });
  }).pipe(TestRuntime.runPromise);

const CHOICES: ReadonlyArray<CreatedCircle> = [
  { kind: "posts", visibility: "public" },
  { kind: "chat", visibility: "public" },
  { kind: "posts", visibility: "private" },
];

test.describe("Creating a circle with a type", () => {
  for (const choice of CHOICES) {
    test(`a ${choice.visibility} ${choice.kind} circle is stored and opens on its surface`, async ({
      adminPage,
      workspaceActors,
    }) => {
      const circle = await makeCircleThroughUI({
        page: adminPage,
        kind: choice.kind,
        visibility: choice.visibility,
      });

      const stored = { organizationId: workspaceActors.workspace.id, slug: circle.slug };

      try {
        await awaitServerMutations(adminPage);
        expect(await circleBySlug(stored)).toEqual(choice);

        if (choice.kind === "chat") {
          await expect(circleChatShell(adminPage, "chat")).toBeVisible();
          await expect(adminPage.locator("#team-wrapper")).toHaveCount(0);
        } else {
          await expect(adminPage.locator("#team-wrapper")).toBeVisible();
          await expect(adminPage.locator("[data-circle-chat-shell]")).toHaveCount(0);
        }
      } finally {
        await deleteCircleBySlug(stored);
      }
    });
  }
});
