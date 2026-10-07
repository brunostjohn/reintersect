import type { APIRequest, Browser } from "@playwright/test";
import type { SeedDiscordImportPerson } from "$e2e/fixtures/discordImport";
import { expect } from "@playwright/test";
import { m } from "@reintersect/copy/messages";
import { Array, Option } from "effect";
import { FAKE_DISCORD_CHANNELS, FAKE_DISCORD_PEOPLE } from "$e2e/fakeDiscord/guild";
import { createAuthenticatedSession, signOutAuthenticatedSession } from "$e2e/fixtures/authSession";
import { DESKTOP_CONTEXT_OPTIONS } from "$e2e/fixtures/browserContext";
import { createChatImportWorkspace } from "$e2e/fixtures/chatImport";
import { createCircle } from "$e2e/fixtures/db";
import {
  readDiscordImport,
  readPostAuthorId,
  readWorkspaceMembership,
  seedDiscordArchiveMessages,
  seedDiscordImport,
  seedDiscordJoiner,
  seedImportedPost,
  signInMemberWithDiscord,
} from "$e2e/fixtures/discordImport";
import { shortId } from "$e2e/fixtures/shortId";
import { test } from "$e2e/fixtures/users";
import { literal } from "./discordWizard";

const JOIN_TIMEOUT = 30_000;

const AUTHORED_MESSAGES = 3;

const { general, engineering } = FAKE_DISCORD_CHANNELS;

const { grace, linus, margaret } = FAKE_DISCORD_PEOPLE;

interface SeedJoinableImportOptions {
  readonly apiRequest: APIRequest;
  readonly joinLink: "open" | "disabled";
  readonly extraPeople?: readonly SeedDiscordImportPerson[];
}

const seedJoinableImport = async ({
  apiRequest,
  joinLink,
  extraPeople = [],
}: SeedJoinableImportOptions) => {
  const fixture = await createChatImportWorkspace({ apiRequest });
  const circleOptions = {
    organizationId: fixture.workspace.id,
    ownerMemberId: fixture.owner.memberId,
    visibility: "public" as const,
  };
  const [generalCircle, engineeringCircle] = await Promise.all([
    createCircle({ ...circleOptions, name: `General ${shortId()}` }),
    createCircle({ ...circleOptions, name: `Engineering ${shortId()}` }),
  ]);
  const seeded = await seedDiscordImport({
    orgId: fixture.workspace.id,
    createdByMemberId: fixture.owner.memberId,
    status: "completed",
    wizardStep: "done",
    channels: [
      {
        sourceChannelId: general,
        name: "general",
        isGeneral: true,
        memberSourceIds: [grace.id],
      },
      { sourceChannelId: engineering, name: "engineering", memberSourceIds: [grace.id] },
    ],
    people: [
      {
        sourceUserId: grace.id,
        displayName: "Grace Hopper",
        username: grace.username,
        inviteDecision: "invite",
      },
      ...extraPeople,
    ],
    groups: [
      {
        name: generalCircle.name,
        isGeneral: true,
        teamId: generalCircle.id,
        channels: [general],
      },
      { name: engineeringCircle.name, teamId: engineeringCircle.id, channels: [engineering] },
    ],
    joinLink,
  });

  await seedDiscordArchiveMessages({
    teamId: generalCircle.id,
    channels: [general],
    count: AUTHORED_MESSAGES,
  });

  return {
    fixture,
    importId: seeded.importId,
    circles: [generalCircle, engineeringCircle] as const,
    joinPath: `/auth/join/${encodeURIComponent(seeded.joinToken ?? "")}`,
    adminName: `${fixture.owner.firstName} ${fixture.owner.lastName}`,
    cleanup: async () => {
      await seeded.cleanup();
      await Promise.all([generalCircle.deleteCircle(), engineeringCircle.deleteCircle()]);
      await fixture.cleanup();
    },
  };
};

interface SignInJoinerOptions {
  readonly browser: Browser;
  readonly apiRequest: APIRequest;
  readonly discordUserId: string;
}

const signInJoiner = async ({ browser, apiRequest, discordUserId }: SignInJoinerOptions) => {
  const joiner = await seedDiscordJoiner({
    email: `e2e-discord-joiner-${shortId()}@reintersect.com`,
    discordUserId,
  });
  const session = await createAuthenticatedSession({ apiRequest, email: joiner.email });
  const context = await browser.newContext({
    ...DESKTOP_CONTEXT_OPTIONS,
    storageState: session.storageState,
  });

  return {
    joiner,
    page: await context.newPage(),
    cleanup: async () => {
      await context.close();
      await signOutAuthenticatedSession(session.requestContext);
      await joiner.deleteUser();
    },
  };
};

test.describe("Join with Discord", () => {
  test("lets a listed Discord member join and land in their circles", async ({
    browser,
    playwright,
  }) => {
    test.setTimeout(120_000);

    const imported = await seedJoinableImport({ apiRequest: playwright.request, joinLink: "open" });
    const signedIn = await signInJoiner({
      browser,
      apiRequest: playwright.request,
      discordUserId: grace.id,
    });
    const { page } = signedIn;
    const [generalCircle, engineeringCircle] = imported.circles;

    try {
      await page.goto(imported.joinPath, { waitUntil: "load" });

      await expect(
        page.getByRole("heading", {
          name: m.chat_import_join_waiting_messages_and_circles({
            messages: AUTHORED_MESSAGES,
            circles: imported.circles.length,
          }),
        }),
      ).toBeVisible({ timeout: JOIN_TIMEOUT });
      await expect(page.getByText("Grace Hopper", { exact: true })).toBeVisible();
      await expect(
        page.getByRole("list", { name: m.chat_import_join_circles_label() }).getByRole("listitem"),
      ).toHaveText([
        new RegExp(literal(generalCircle.name)),
        new RegExp(literal(engineeringCircle.name)),
      ]);

      await page
        .getByRole("button", {
          name: m.chat_import_join_join({ workspace: imported.fixture.workspace.name }),
        })
        .click();
      await expect(page).not.toHaveURL(/\/auth\/join\//, { timeout: JOIN_TIMEOUT });

      const membership = await readWorkspaceMembership({
        orgId: imported.fixture.workspace.id,
        userId: signedIn.joiner.userId,
      });
      const joined = await readDiscordImport(imported.fixture.workspace.id);
      const person = Array.findFirst(
        joined.people,
        ({ sourceUserId }) => sourceUserId === grace.id,
      );

      expect(membership).not.toBeNull();
      expect(Array.map(membership?.teamMember ?? [], ({ teamId }) => teamId).sort()).toEqual(
        [generalCircle.id, engineeringCircle.id].sort(),
      );
      expect(joined.joinedCount).toBe(1);
      expect(Option.getOrNull(person)).toMatchObject({
        inviteStatus: "joined",
        matchedMemberId: membership?.id,
      });
    } finally {
      await signedIn.cleanup();
      await imported.cleanup();
    }
  });

  test("asks a Discord member the admin didn't add to ask them", async ({
    browser,
    playwright,
  }) => {
    const imported = await seedJoinableImport({ apiRequest: playwright.request, joinLink: "open" });
    const signedIn = await signInJoiner({
      browser,
      apiRequest: playwright.request,
      discordUserId: linus.id,
    });
    const { page } = signedIn;

    try {
      await page.goto(imported.joinPath, { waitUntil: "load" });

      await expect(
        page.getByRole("heading", {
          name: m.chat_import_join_not_on_list_heading({ admin: imported.adminName }),
        }),
      ).toBeVisible({ timeout: JOIN_TIMEOUT });
      await expect(
        page.getByText(m.chat_import_join_not_on_list_description({ admin: imported.adminName })),
      ).toBeVisible();
      await expect(
        page.getByRole("button", { name: m.chat_import_join_use_different_account() }),
      ).toBeVisible();
      expect(
        await readWorkspaceMembership({
          orgId: imported.fixture.workspace.id,
          userId: signedIn.joiner.userId,
        }),
      ).toBeNull();
    } finally {
      await signedIn.cleanup();
      await imported.cleanup();
    }
  });

  test("says the link no longer works once the admin turns it off", async ({
    browser,
    playwright,
  }) => {
    const imported = await seedJoinableImport({
      apiRequest: playwright.request,
      joinLink: "disabled",
    });
    const context = await browser.newContext(DESKTOP_CONTEXT_OPTIONS);

    try {
      const page = await context.newPage();

      await page.goto(imported.joinPath, { waitUntil: "load" });

      await expect(
        page.getByRole("heading", { name: m.chat_import_join_link_off_heading() }),
      ).toBeVisible({ timeout: JOIN_TIMEOUT });
      await expect(
        page.getByText(m.chat_import_join_link_off_description({ admin: imported.adminName })),
      ).toBeVisible();
      await expect(
        page.getByRole("link", { name: m.chat_import_join_go_to_reintersect() }),
      ).toBeVisible();
      await expect(page.getByRole("button", { name: m.chat_import_join_continue() })).toHaveCount(
        0,
      );
    } finally {
      await context.close();
      await imported.cleanup();
    }
  });

  test("lets a member with Discord linked bring their messages over", async ({
    browser,
    playwright,
  }) => {
    test.setTimeout(120_000);

    const imported = await seedJoinableImport({
      apiRequest: playwright.request,
      joinLink: "open",
      extraPeople: [
        {
          sourceUserId: margaret.id,
          displayName: "Margaret Hamilton",
          username: margaret.username,
        },
      ],
    });
    const [generalCircle] = imported.circles;
    const importedPost = await seedImportedPost({
      importId: imported.importId,
      sourceUserId: margaret.id,
      circle: generalCircle,
    });
    const signedIn = await signInMemberWithDiscord({
      browser,
      apiRequest: playwright.request,
      organizationId: imported.fixture.workspace.id,
      discordUserId: margaret.id,
    });
    const { page } = signedIn;

    try {
      await page.goto(imported.joinPath, { waitUntil: "load" });

      const bringOver = page.getByRole("button", { name: m.chat_import_join_bring_messages() });

      await expect(bringOver).toBeVisible({ timeout: JOIN_TIMEOUT });
      await expect(page.getByText("Margaret Hamilton", { exact: true })).toBeVisible();
      await expect(
        page.getByRole("button", {
          name: m.chat_import_join_join({ workspace: imported.fixture.workspace.name }),
        }),
      ).toHaveCount(0);

      await bringOver.click();
      await expect(page).not.toHaveURL(/\/auth\/join\//, { timeout: JOIN_TIMEOUT });

      const claimed = await readDiscordImport(imported.fixture.workspace.id);
      const person = Array.findFirst(
        claimed.people,
        ({ sourceUserId }) => sourceUserId === margaret.id,
      );
      const membership = await readWorkspaceMembership({
        orgId: imported.fixture.workspace.id,
        userId: signedIn.user.userId,
      });

      expect(Option.getOrNull(person)).toMatchObject({
        inviteStatus: "alreadyMember",
        matchedMemberId: signedIn.memberId,
        matchedUserId: signedIn.user.userId,
      });
      expect(await readPostAuthorId(importedPost.postId)).toBe(signedIn.memberId);
      expect(membership).toMatchObject({ id: signedIn.memberId, teamMember: [] });
      expect(claimed.joinedCount).toBe(0);
    } finally {
      await importedPost.cleanup();
      await signedIn.cleanup();
      await imported.cleanup();
    }
  });
});
