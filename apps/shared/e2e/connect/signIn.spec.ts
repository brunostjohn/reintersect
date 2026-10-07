import { randomBytes } from "node:crypto";
import { expect, type Page, test } from "@playwright/test";
import { connectViewPath } from "@reintersect/effect/schema/permalinkUrls";
import {
  createFakeDiscordUser,
  fakeDiscordUserCookie,
} from "$dashboard-e2e/fakeDiscord/connectClient";
import { fakeSlackUserCookie } from "$dashboard-e2e/fakeSlack/oidc";
import { seedGatedConnection } from "$e2e/fixtures/connectGateSeed";

const gate = (page: Page) => page.getByTestId("connect-viewer-gate");

const runTag = () => randomBytes(4).toString("hex").toUpperCase();

const slackPerson = (name: string) => ({ userId: `U${runTag()}`, teamId: "TLUMEN", name });

const meta = (page: Page, property: string) => page.locator(`meta[property="${property}"]`);

interface SignInThroughGateOptions {
  readonly page: Page;
  readonly view: { readonly connectionId: string; readonly key: string };
  readonly provider: "Slack" | "Discord";
}

const signInThroughGate = async ({ page, view, provider }: SignInThroughGateOptions) => {
  await page.goto(connectViewPath(view));
  await gate(page)
    .getByRole("link", { name: `Sign in with ${provider}` })
    .click();
};

test.describe("Connect viewer sign-in with Slack", () => {
  test("someone in the Slack channel signs in, sees who they are and can sign out", async ({
    page,
    context,
  }) => {
    const priya = slackPerson("Priya Natarajan");
    const connection = await seedGatedConnection({
      provider: "slack",
      roster: [{ externalUserId: priya.userId, displayName: priya.name }],
    });

    try {
      await context.addCookies([fakeSlackUserCookie(priya)]);
      await signInThroughGate({ page, view: connection.view, provider: "Slack" });

      await expect(page).toHaveURL(new RegExp(`${connectViewPath(connection.view)}$`, "u"));
      await expect(page.getByTestId("connect-viewer-index")).toContainText(connection.postTitle);

      const account = page.getByTestId("connect-viewer-account");

      await expect(account).toContainText(`Signed in as ${priya.name}`);
      await account.getByRole("button", { name: "Sign out" }).click();
      await expect(gate(page)).toHaveAttribute("data-gate-state", "signIn");
      await expect(page.getByTestId("connect-viewer-index")).toHaveCount(0);
    } finally {
      await connection.cleanup();
    }
  });

  test("someone outside the Slack channel is told who they signed in as", async ({
    page,
    context,
  }) => {
    const insider = slackPerson("Priya Natarajan");
    const outsider = slackPerson("Omar Haddad");
    const connection = await seedGatedConnection({
      provider: "slack",
      roster: [{ externalUserId: insider.userId, displayName: insider.name }],
    });

    try {
      await context.addCookies([fakeSlackUserCookie(outsider)]);
      await signInThroughGate({ page, view: connection.view, provider: "Slack" });

      await expect(page).toHaveURL(/\/auth\?.*gate=not_member/u);
      await expect(gate(page)).toHaveAttribute("data-gate-state", "notMember");
      await expect(gate(page).getByRole("heading", { level: 1 })).toHaveText(
        `${outsider.name} isn't in this channel`,
      );
      await expect(page.getByTestId("connect-viewer-index")).toHaveCount(0);
    } finally {
      await connection.cleanup();
    }
  });

  test("rotating the read-only link signs every reader out", async ({ page, context }) => {
    const priya = slackPerson("Priya Natarajan");
    const connection = await seedGatedConnection({
      provider: "slack",
      roster: [{ externalUserId: priya.userId, displayName: priya.name }],
    });

    try {
      await context.addCookies([fakeSlackUserCookie(priya)]);
      await signInThroughGate({ page, view: connection.view, provider: "Slack" });
      await expect(page.getByTestId("connect-viewer-index")).toContainText(connection.postTitle);

      const rotatedKey = await connection.rotateLink();
      const stale = await page.goto(connectViewPath(connection.view));

      expect(stale?.status(), "the old link stops working").toBe(404);

      await page.goto(connectViewPath({ ...connection.view, key: rotatedKey }));
      await expect(gate(page), "the new link asks the reader to sign in again").toHaveAttribute(
        "data-gate-state",
        "signIn",
      );
      await expect(page.getByTestId("connect-viewer-index")).toHaveCount(0);
    } finally {
      await connection.cleanup();
    }
  });
});

test.describe("Connect viewer sign-in with Discord", () => {
  test("someone who can see the Discord channel signs in and reads the circle", async ({
    page,
    context,
  }) => {
    const ada = await createFakeDiscordUser({ username: "ada", globalName: "Ada Lovelace" });
    const connection = await seedGatedConnection({
      provider: "discord",
      roster: [{ externalUserId: ada.id, displayName: ada.name }],
    });

    try {
      await context.addCookies([fakeDiscordUserCookie(ada.id)]);
      await signInThroughGate({ page, view: connection.view, provider: "Discord" });

      await expect(page).toHaveURL(new RegExp(`${connectViewPath(connection.view)}$`, "u"));
      await expect(page.getByTestId("connect-viewer-index")).toContainText(connection.postTitle);
      await expect(page.getByTestId("connect-viewer-account")).toContainText(
        `Signed in as ${ada.name}`,
      );
    } finally {
      await connection.cleanup();
    }
  });

  test("someone who can't see the Discord channel is turned away by name", async ({
    page,
    context,
  }) => {
    const ada = await createFakeDiscordUser({ username: "ada", globalName: "Ada Lovelace" });
    const linus = await createFakeDiscordUser({ username: "linus", globalName: "Linus Pauling" });
    const connection = await seedGatedConnection({
      provider: "discord",
      roster: [{ externalUserId: ada.id, displayName: ada.name }],
    });

    try {
      await context.addCookies([fakeDiscordUserCookie(linus.id)]);
      await signInThroughGate({ page, view: connection.view, provider: "Discord" });

      await expect(gate(page)).toHaveAttribute("data-gate-state", "notMember");
      await expect(gate(page).getByRole("heading", { level: 1 })).toHaveText(
        `${linus.name} isn't in this channel`,
      );
      await expect(gate(page).getByRole("link", { name: "Use another account" })).toBeVisible();
    } finally {
      await connection.cleanup();
    }
  });

  test.describe("without JavaScript", () => {
    test.use({ javaScriptEnabled: false });

    test("the Discord link unfurls as the generic card for the host", async ({ page }) => {
      const connection = await seedGatedConnection({ provider: "discord", roster: [] });

      try {
        const response = await page.goto(connectViewPath(connection.view));

        expect(response?.status()).toBe(200);
        expect((await response?.text()) ?? "").not.toContain(connection.postTitle);
        await expect(meta(page, "og:title")).toHaveAttribute(
          "content",
          "Shared by Reintersect on Reintersect",
        );
        await expect(meta(page, "og:description")).toHaveAttribute(
          "content",
          "Sign in with Discord to view",
        );
      } finally {
        await connection.cleanup();
      }
    });
  });
});
