import type { Locator, Page } from "@playwright/test";
import { expect } from "@playwright/test";
import { shortId } from "$e2e/fixtures";
import { openCircleChat, openMenuFrom, circleChatTest as test } from "$e2e/fixtures/circleChat";
import {
  type ChatConversation,
  createChatConversation,
  createCircleStatus,
} from "$e2e/fixtures/circleChatSeed";
import {
  conversationRow,
  conversationsEmptyState,
  conversationsPersonFilter,
  conversationsStatusFilter,
  conversationsTabs,
  conversationsView,
} from "$e2e/fixtures/circleChatViews";

interface ExpectListedOptions {
  page: Page;
  shown: readonly ChatConversation[];
  hidden: readonly ChatConversation[];
}

const expectListed = async ({ page, shown, hidden }: ExpectListedOptions) => {
  for (const conversation of shown) {
    await expect(
      conversationRow(page, conversation.id).getByRole("link", { name: conversation.title }),
    ).toBeVisible({ timeout: 30_000 });
  }

  for (const conversation of hidden) {
    await expect(conversationRow(page, conversation.id)).toHaveCount(0);
  }
};

const paramIs = (name: string, value: string | null) => (url: URL) =>
  url.searchParams.get(name) === value;

const conversationsTab = (page: Page, name: string | RegExp) =>
  conversationsTabs(page).getByRole("button", { name, exact: true });

interface ChooseRadioOptions {
  page: Page;
  trigger: Locator;
  name: string;
}

const chooseRadio = async ({ page, trigger, name }: ChooseRadioOptions) => {
  const menu = await openMenuFrom({ page, trigger });

  await menu.getByRole("menuitemradio", { name, exact: true }).click();
  await expect(menu).toHaveCount(0);
};

test.describe("Circle chat Conversations filters", () => {
  test("the tabs show what waits on you, what's done this week and everything", async ({
    adminPage,
    chatCircle,
    workspaceActors,
  }) => {
    const authorMemberId = workspaceActors.admin.memberId;
    const discussing = await createChatConversation({
      authorMemberId,
      circle: chatCircle,
      title: `Launch checklist ${shortId()}`,
    });
    const waiting = await createChatConversation({
      authorMemberId,
      circle: chatCircle,
      title: `Pricing review ${shortId()}`,
      card: { phase: "waiting", waitingOnMemberIds: [workspaceActors.admin.memberId] },
    });
    const done = await createChatConversation({
      authorMemberId,
      circle: chatCircle,
      title: `Offsite booking ${shortId()}`,
      card: { phase: "done" },
    });
    const everything = [discussing, waiting, done];

    await openCircleChat({ page: adminPage, circle: chatCircle, view: "conversations" });
    await expectListed({ page: adminPage, shown: everything, hidden: [] });

    const needsMe = conversationsTab(adminPage, /^Needs me/);
    await needsMe.click();
    await expect(adminPage).toHaveURL(paramIs("tab", "needsMe"));
    await expect(needsMe).toHaveAttribute("aria-pressed", "true");
    await expectListed({ page: adminPage, shown: [waiting], hidden: [discussing, done] });

    await conversationsTab(adminPage, "Done this week").click();
    await expect(adminPage).toHaveURL(paramIs("tab", "doneSince"));
    await expectListed({ page: adminPage, shown: [done], hidden: [discussing, waiting] });

    await conversationsTab(adminPage, / working$/).click();
    await expect(adminPage).toHaveURL(paramIs("tab", "agentWorking"));
    await expect(conversationsEmptyState(adminPage)).toHaveAttribute(
      "data-conversations-empty",
      "agentWorking",
    );
    await expectListed({ page: adminPage, shown: [], hidden: everything });

    await conversationsTab(adminPage, "All").click();
    await expect(adminPage).toHaveURL(paramIs("tab", null));
    await expectListed({ page: adminPage, shown: everything, hidden: [] });
  });

  test("the status filter narrows to a phase or one of the circle's own statuses", async ({
    adminPage,
    chatCircle,
    workspaceActors,
  }) => {
    const authorMemberId = workspaceActors.admin.memberId;
    const blockedStatus = await createCircleStatus({
      circle: chatCircle,
      phase: "doing",
      label: `Blocked on legal ${shortId()}`,
    });
    const discussing = await createChatConversation({
      authorMemberId,
      circle: chatCircle,
      title: `Launch checklist ${shortId()}`,
    });
    const agreed = await createChatConversation({
      authorMemberId,
      circle: chatCircle,
      title: `Beta date ${shortId()}`,
      card: { phase: "agreed", agreedStatement: "Ship the beta on Friday" },
    });
    const blocked = await createChatConversation({
      authorMemberId,
      circle: chatCircle,
      title: `Vendor contract ${shortId()}`,
      card: { phase: "doing", circleStatusId: blockedStatus.id },
    });
    const statusFilter = conversationsStatusFilter(adminPage);

    await openCircleChat({ page: adminPage, circle: chatCircle, view: "conversations" });
    await expectListed({ page: adminPage, shown: [discussing, agreed, blocked], hidden: [] });

    await chooseRadio({ page: adminPage, trigger: statusFilter, name: "Agreed" });
    await expect(adminPage).toHaveURL(paramIs("status", "agreed"));
    await expect(statusFilter).toContainText("Agreed");
    await expectListed({ page: adminPage, shown: [agreed], hidden: [discussing, blocked] });

    await chooseRadio({ page: adminPage, trigger: statusFilter, name: blockedStatus.label });
    await expect(adminPage).toHaveURL(paramIs("status", blockedStatus.id));
    await expectListed({ page: adminPage, shown: [blocked], hidden: [discussing, agreed] });

    await chooseRadio({ page: adminPage, trigger: statusFilter, name: "Any status" });
    await expect(adminPage).toHaveURL(paramIs("status", null));
    await expectListed({ page: adminPage, shown: [discussing, agreed, blocked], hidden: [] });
  });

  test("the person filter keeps the conversations that person took part in", async ({
    adminPage,
    chatCircle,
    workspaceActors,
  }) => {
    const mine = await createChatConversation({
      authorMemberId: workspaceActors.admin.memberId,
      circle: chatCircle,
      title: `Launch checklist ${shortId()}`,
    });
    const theirs = await createChatConversation({
      authorMemberId: workspaceActors.user.memberId,
      circle: chatCircle,
      title: `Hiring plan ${shortId()}`,
    });
    const personFilter = conversationsPersonFilter(adminPage);

    await openCircleChat({ page: adminPage, circle: chatCircle, view: "conversations" });
    await expectListed({ page: adminPage, shown: [mine, theirs], hidden: [] });

    await chooseRadio({ page: adminPage, trigger: personFilter, name: workspaceActors.user.name });
    await expect(adminPage).toHaveURL(paramIs("person", workspaceActors.user.memberId));
    await expect(personFilter).toContainText(workspaceActors.user.name);
    await expectListed({ page: adminPage, shown: [theirs], hidden: [mine] });

    await chooseRadio({ page: adminPage, trigger: personFilter, name: "Anyone" });
    await expect(adminPage).toHaveURL(paramIs("person", null));
    await expectListed({ page: adminPage, shown: [mine, theirs], hidden: [] });
  });

  test("search narrows by title, and a search with no match offers to clear the filters", async ({
    adminPage,
    chatCircle,
    workspaceActors,
  }) => {
    const authorMemberId = workspaceActors.admin.memberId;
    const launch = await createChatConversation({
      authorMemberId,
      circle: chatCircle,
      title: `Launch checklist ${shortId()}`,
    });
    const pricing = await createChatConversation({
      authorMemberId,
      circle: chatCircle,
      title: `Pricing page ${shortId()}`,
    });
    const search = conversationsView(adminPage).getByRole("searchbox", {
      name: "Search",
      exact: true,
    });
    const noMatch = `nothing like this ${shortId()}`;

    await openCircleChat({ page: adminPage, circle: chatCircle, view: "conversations" });
    await expectListed({ page: adminPage, shown: [launch, pricing], hidden: [] });

    await search.fill("pricing page");
    await expect(adminPage).toHaveURL(paramIs("q", "pricing page"));
    await expectListed({ page: adminPage, shown: [pricing], hidden: [launch] });

    await search.fill(noMatch);
    await expect(adminPage).toHaveURL(paramIs("q", noMatch));

    const empty = conversationsEmptyState(adminPage);
    await expect(empty).toHaveAttribute("data-conversations-empty", "filtered");
    await expect(empty).toContainText("No conversations match");
    await expectListed({ page: adminPage, shown: [], hidden: [launch, pricing] });

    await empty.getByRole("button", { name: "Clear filters", exact: true }).click();

    await expect(adminPage).toHaveURL(paramIs("q", null));
    await expect(search).toHaveValue("");
    await expectListed({ page: adminPage, shown: [launch, pricing], hidden: [] });
  });

  test("List, Table and Board preserve the same filters, including Quiet", async ({
    adminPage,
    chatCircle,
    workspaceActors,
  }) => {
    const quiet = await createChatConversation({
      authorMemberId: workspaceActors.admin.memberId,
      circle: chatCircle,
      title: `Quiet launch ${shortId()}`,
      card: { phase: "quiet" },
    });
    const other = await createChatConversation({
      authorMemberId: workspaceActors.admin.memberId,
      circle: chatCircle,
      title: `Other launch ${shortId()}`,
    });

    await openCircleChat({ page: adminPage, circle: chatCircle, view: "conversations" });
    await chooseRadio({
      page: adminPage,
      trigger: conversationsStatusFilter(adminPage),
      name: "Quiet",
    });
    await expectListed({ page: adminPage, shown: [quiet], hidden: [other] });

    const display = conversationsView(adminPage).getByRole("button", {
      name: "Display conversations as",
      exact: true,
    });
    await chooseRadio({ page: adminPage, trigger: display, name: "Table" });
    await expect(adminPage).toHaveURL(paramIs("display", null));
    await expectListed({ page: adminPage, shown: [quiet], hidden: [other] });

    await chooseRadio({ page: adminPage, trigger: display, name: "Board" });
    await expect(adminPage).toHaveURL(paramIs("display", "board"));
    await expect(adminPage).toHaveURL(paramIs("status", "quiet"));
    await expect(
      conversationsView(adminPage).locator(`[data-board-card="${quiet.id}"]`),
    ).toBeVisible();
    await expect(
      conversationsView(adminPage).locator(`[data-board-card="${other.id}"]`),
    ).toHaveCount(0);

    await chooseRadio({ page: adminPage, trigger: display, name: "List" });
    await expect(adminPage).toHaveURL(paramIs("display", "list"));
    await expectListed({ page: adminPage, shown: [quiet], hidden: [other] });
    await chooseRadio({ page: adminPage, trigger: display, name: "Table" });
    await expect(adminPage).toHaveURL(paramIs("display", null));
    await adminPage.setViewportSize({ width: 390, height: 844 });
    await expect(display).toHaveCount(0);
    await expect(conversationRow(adminPage, quiet.id)).toBeVisible();
  });

  test("a circle with no conversations says so", async ({ adminPage, chatCircle }) => {
    await openCircleChat({ page: adminPage, circle: chatCircle, view: "conversations" });

    const empty = conversationsEmptyState(adminPage);
    await expect(empty).toHaveAttribute("data-conversations-empty", "circle", { timeout: 30_000 });
    await expect(empty).toContainText("No conversations yet");
  });
});
