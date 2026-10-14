import type { CallSummary } from "@reintersect/calls";
import { randomBytes } from "node:crypto";
import { type APIRequestContext, expect, type Page } from "@playwright/test";
import { PrismaPg } from "@prisma/adapter-pg";
import { CALL_SUMMARY_SCHEMA_VERSION } from "@reintersect/calls/versions";
import { PrismaClient } from "@reintersect/database";
import {
  createCircle,
  createPost,
  settlePendingServerMutations,
  shortId,
  type TestCircle,
  type TestPost,
  isolatedTest as test,
} from "$e2e/fixtures";
import { DESKTOP_CONTEXT_OPTIONS } from "$e2e/fixtures/browserContext";
import { createWorkspaceActors, type WorkspaceActors } from "$e2e/fixtures/workspaceActors";

const adapter = new PrismaPg({ connectionString: process.env.DATABASE_URL, max: 1 });
const prisma = new PrismaClient({ adapter });

const E2E_BACKEND_URL = `http://127.0.0.1:${process.env.STACK_E2E_BACKEND_PORT ?? "3007"}`;

const PUBLIC_POST_URL = /\/post\/([A-Za-z0-9_-]{43})$/;

const CALL_SECONDS = 1800;

const publicLinkStatus = async (request: APIRequestContext, token: string) =>
  (await request.get(`${E2E_BACKEND_URL}/public-links/${token}`)).status();

const sharePostPublicly = async (page: Page, post: TestPost) => {
  await post.navigateTo({ page });
  await page
    .getByRole("article", { name: "Original post", exact: true })
    .getByRole("button", { name: "More options", exact: true })
    .click();
  await page.getByRole("menuitem", { name: "Share publicly", exact: true }).click();
  await expect(page.getByRole("menu")).toBeHidden();

  const dialog = page.getByRole("dialog", {
    name: "Share this conversation publicly",
    exact: true,
  });
  const field = dialog.getByRole("textbox", { name: "Public link", exact: true });

  await dialog.getByRole("button", { name: "Create link", exact: true }).click();
  await expect(field).toHaveValue(PUBLIC_POST_URL, { timeout: 15_000 });

  const url = await field.inputValue();
  const token = PUBLIC_POST_URL.exec(url)?.[1];

  if (token === undefined) throw new Error(`Expected a public post URL, got ${url}`);

  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();

  return { url, token };
};

interface CreateSharedRecapOptions {
  circle: TestCircle;
  post: TestPost;
  memberId: string;
  organizationId: string;
}

const createSharedRecap = async ({
  circle,
  post,
  memberId,
  organizationId,
}: CreateSharedRecapOptions) => {
  const endedAt = new Date();
  const title = `Pricing sync ${shortId()}`;
  const headline = `Keep the pricing pilot small ${shortId()}`;
  const summary = {
    schemaVersion: CALL_SUMMARY_SCHEMA_VERSION,
    headline,
    overview: { text: "The team agreed to keep the pilot to two customers.", cites: ["s1"] },
    purposes: ["sync"],
    counterpart: null,
    nextSteps: [],
    topics: [],
  } satisfies CallSummary;
  const call = await prisma.call.create({
    data: {
      organizationId,
      teamId: circle.id,
      postId: post.id,
      createdById: memberId,
      status: "ended",
      title,
      shareToken: randomBytes(32).toString("base64url"),
      roomName: `e2e-public-links-${shortId()}`,
      startedAt: new Date(endedAt.getTime() - CALL_SECONDS * 1000),
      endedAt,
      durationSeconds: CALL_SECONDS,
      processingStatus: "ready",
      summary,
      summaryAt: endedAt,
      recapShareToken: randomBytes(32).toString("base64url"),
      recapSharedAt: endedAt,
      recapSharedById: memberId,
    },
    select: { id: true },
  });

  return {
    headline,
    title,
    url: `/circles/${circle.slug}/conversation/${post.id}/call/${call.id}/summary`,
    id: call.id,
  };
};

interface WorkspaceSharingStateOptions {
  callId: string;
  organizationId: string;
}

const workspaceSharingState = async ({ callId, organizationId }: WorkspaceSharingStateOptions) => {
  const [organization, links, call] = await Promise.all([
    prisma.organization.findUniqueOrThrow({
      where: { id: organizationId },
      select: { publicLinksEnabled: true },
    }),
    prisma.publicLink.count({ where: { organizationId } }),
    prisma.call.findUniqueOrThrow({ where: { id: callId }, select: { recapShareToken: true } }),
  ]);

  return {
    enabled: organization.publicLinksEnabled,
    links,
    recapShared: call.recapShareToken !== null,
  };
};

interface RecapPage {
  headline: string;
  url: string;
}

const openRecap = async (page: Page, recap: RecapPage) => {
  await page.goto(recap.url, { waitUntil: "load" });
  await expect(page.getByText(recap.headline, { exact: true }).first()).toBeVisible({
    timeout: 30_000,
  });
};

const openWorkspacePublicLinks = async (page: Page) => {
  await page.goto("/settings/workspace/public-links", { waitUntil: "load" });
  await expect(page.getByRole("switch", { name: "Allow public links", exact: true })).toBeVisible({
    timeout: 30_000,
  });
};

interface OwnWorkspaceFixtures {
  ownWorkspace: WorkspaceActors;
  ownerPage: Page;
}

const ownWorkspaceTest = test.extend<OwnWorkspaceFixtures>({
  ownWorkspace: async ({ playwright }, use, testInfo) => {
    const { actors, cleanup } = await createWorkspaceActors({
      apiRequest: playwright.request,
      workerIndex: testInfo.workerIndex,
    });

    await use(actors);
    await cleanup();
  },
  ownerPage: async ({ browser, ownWorkspace }, use) => {
    const context = await browser.newContext({
      ...DESKTOP_CONTEXT_OPTIONS,
      storageState: ownWorkspace.adminStorageState,
    });
    const page = await context.newPage();

    await use(page);
    await settlePendingServerMutations(page);
    await context.close();
  },
});

test.describe("personal public links settings", () => {
  test("lists the links you shared and stops one from its row menu", async ({
    adminPage: page,
    request,
    workspaceActors,
  }) => {
    const circle = await createCircle({
      kind: "posts",
      organizationId: workspaceActors.workspace.id,
      ownerMemberId: workspaceActors.admin.memberId,
    });
    const post = await createPost({ authorMemberId: workspaceActors.admin.memberId, circle });
    const link = await sharePostPublicly(page, post);

    await page.goto("/settings/public-links", { waitUntil: "load" });
    await expect(page.getByRole("heading", { name: "Public links", exact: true })).toBeVisible({
      timeout: 30_000,
    });

    const row = page
      .getByRole("list", { name: "Public links", exact: true })
      .getByRole("listitem")
      .filter({ hasText: post.title });

    await expect(row).toBeVisible({ timeout: 15_000 });
    await expect(row).toContainText("Conversation");
    await expect(row).toContainText(circle.name);
    await expect(row.getByRole("link", { name: post.title })).toHaveAttribute("href", link.url);

    await page.getByRole("button", { name: `Actions for ${post.title}`, exact: true }).click();
    await page.getByRole("menuitem", { name: "Stop sharing", exact: true }).click();
    await expect(page.getByRole("menu")).toBeHidden();
    await expect(row).toHaveCount(0);
    await expect.poll(() => publicLinkStatus(request, link.token), { timeout: 15_000 }).toBe(404);

    await post.deletePost();
    await circle.deleteCircle();
  });
});

ownWorkspaceTest.describe("workspace public links settings", () => {
  ownWorkspaceTest(
    "turning public links off revokes every link and turning them on revives none",
    async ({ ownWorkspace, ownerPage: page, request }) => {
      ownWorkspaceTest.slow();

      const organizationId = ownWorkspace.workspace.id;
      const { memberId } = ownWorkspace.admin;
      const circle = await createCircle({ kind: "posts", organizationId, ownerMemberId: memberId });
      const post = await createPost({ authorMemberId: memberId, circle });
      const recap = await createSharedRecap({ circle, post, memberId, organizationId });
      const link = await sharePostPublicly(page, post);

      await openRecap(page, recap);
      await expect(page.getByRole("button", { name: "Shared", exact: true })).toBeVisible();

      await openWorkspacePublicLinks(page);

      const allow = page.getByRole("switch", { name: "Allow public links", exact: true });
      const list = page.getByRole("list", { name: "Links in this workspace", exact: true });
      const recaps = page.getByRole("list", { name: "Call recaps", exact: true });

      await expect(allow).toBeChecked();
      await expect(list.getByRole("listitem")).toHaveCount(1, { timeout: 15_000 });
      await expect(list.getByRole("listitem").filter({ hasText: post.title })).toBeVisible();
      await page.getByRole("button", { name: "Call recaps", exact: true }).click();
      await expect(recaps.getByRole("listitem")).toHaveCount(1, { timeout: 15_000 });
      await expect(recaps.getByRole("listitem").filter({ hasText: recap.title })).toBeVisible();

      await allow.click();

      const confirm = page.getByRole("alertdialog", { name: "Turn off public links?" });

      await expect(confirm).toContainText(
        "2 public links will stop working, call recap links included.",
      );
      await confirm.getByRole("button", { name: "Turn off public links", exact: true }).click();
      await expect(confirm).toBeHidden();
      await expect(allow).not.toBeChecked();
      await expect(list).toHaveCount(0);
      await expect(recaps).toHaveCount(0);
      await expect(
        page.getByText(
          "Members can't create public links. Turning them on again won't bring back old links.",
          { exact: true },
        ),
      ).toBeVisible();
      await expect
        .poll(() => workspaceSharingState({ callId: recap.id, organizationId }), {
          timeout: 15_000,
        })
        .toEqual({ enabled: false, links: 0, recapShared: false });
      await expect.poll(() => publicLinkStatus(request, link.token), { timeout: 15_000 }).toBe(404);

      await post.navigateTo({ page });
      await expect(
        page.getByRole("button", { name: "Manage public link", exact: true }),
      ).toHaveCount(0);
      await expect(
        page.getByTitle("Anyone with the link can see a copy of this conversation."),
      ).toHaveCount(0);
      await page
        .getByRole("article", { name: "Original post", exact: true })
        .getByRole("button", { name: "More options", exact: true })
        .click();
      await expect(
        page.getByRole("menuitem", { name: "Delete conversation", exact: true }),
      ).toBeVisible();
      await expect(page.getByRole("menuitem", { name: "Share publicly", exact: true })).toHaveCount(
        0,
      );
      await page.keyboard.press("Escape");
      await expect(page.getByRole("menu")).toBeHidden();

      await openRecap(page, recap);
      await expect(page.getByRole("button", { name: "Shared", exact: true })).toHaveCount(0);
      await expect(page.getByRole("button", { name: "Share", exact: true })).toHaveCount(0);

      await openWorkspacePublicLinks(page);
      await expect(allow).not.toBeChecked();

      await allow.click();
      await expect(allow).toBeChecked();
      await expect(page.getByRole("alertdialog")).toHaveCount(0);
      await expect(page.getByText("No public links yet", { exact: true })).toBeVisible({
        timeout: 15_000,
      });
      await expect
        .poll(() => workspaceSharingState({ callId: recap.id, organizationId }), {
          timeout: 15_000,
        })
        .toEqual({ enabled: true, links: 0, recapShared: false });
      await expect.poll(() => publicLinkStatus(request, link.token), { timeout: 15_000 }).toBe(404);

      await openRecap(page, recap);
      await expect(page.getByRole("button", { name: "Share", exact: true })).toBeVisible();
      await expect(page.getByRole("button", { name: "Shared", exact: true })).toHaveCount(0);
    },
  );
});
