import type { DiscordJoinInfo, DiscordJoinMatch, DiscordJoinView } from "./types";
import { cleanup, fireEvent, render, screen } from "@testing-library/svelte";
import { Option } from "effect";
import { afterEach, expect, test, vi } from "vitest";
import DiscordJoinScreen from "./DiscordJoinScreen.svelte";

vi.mock("$app/paths", () => ({ resolve: (path: string) => path }));

Element.prototype.animate = () => ({ cancel: vi.fn(), finished: Promise.resolve() }) as never;

const INVITE: DiscordJoinInfo = {
  active: true,
  workspace: { name: "Acme", logoUrl: Option.none() },
  server: { name: "Acme HQ", iconUrl: Option.none() },
  admin: { name: "Maya", imageUrl: Option.none() },
};

const MATCH: DiscordJoinMatch = {
  _tag: "match",
  person: { displayName: "Jordan Okafor", avatarUrl: Option.none() },
  messageCount: 214,
  circles: [
    { name: "Engineering", emoji: "🛠️" },
    { name: "Design", emoji: "🎨" },
  ],
};

const handlers = () => ({
  onContinue: vi.fn(),
  onJoin: vi.fn(),
  onEnterWorkspace: vi.fn(),
  onClaimThenEnter: vi.fn(),
  onRetry: vi.fn(),
  onUseDifferentAccount: vi.fn(),
});

const renderView = (view: DiscordJoinView) => {
  const callbacks = handlers();

  render(DiscordJoinScreen, { view, signingOut: false, ...callbacks });

  return callbacks;
};

afterEach(() => cleanup());

test("asks a signed-out visitor to continue with Discord", async () => {
  const { onContinue } = renderView({
    kind: "signIn",
    invite: INVITE,
    problem: Option.none(),
    remedy: "discord",
    starting: false,
    signedIn: false,
  });

  expect(screen.getByRole("heading", { name: "Maya moved Acme HQ to Reintersect" })).toBeTruthy();
  expect(screen.queryByRole("button", { name: "Use a different account" })).toBeNull();
  await fireEvent.click(screen.getByRole("button", { name: "Continue with Discord" }));
  expect(onContinue).toHaveBeenCalledOnce();
});

test("leads a signed-in visitor whose Discord email differs to another account", async () => {
  const { onUseDifferentAccount } = renderView({
    kind: "signIn",
    invite: INVITE,
    problem: Option.some("emailMismatch"),
    remedy: "differentAccount",
    starting: false,
    signedIn: true,
  });

  expect(screen.getByRole("alert").textContent).toContain(
    "Your Discord email doesn't match the account you're signed in with.",
  );
  expect(screen.queryByRole("button", { name: "Continue with Discord" })).toBeNull();
  expect(screen.getAllByRole("button", { name: "Use a different account" })).toHaveLength(1);
  await fireEvent.click(screen.getByRole("button", { name: "Use a different account" }));
  expect(onUseDifferentAccount).toHaveBeenCalledOnce();
});

test("leads with the email code path when Discord sign-in can't finish", () => {
  renderView({
    kind: "signIn",
    invite: INVITE,
    problem: Option.some("accountNotLinked"),
    remedy: "emailCode",
    starting: false,
    signedIn: false,
  });

  expect(screen.getByRole("alert").textContent).toContain("Sign in with an email code first");
  expect(
    screen.getByRole("link", { name: "Sign in with an email code" }).getAttribute("href"),
  ).toBe("/auth");
  expect(screen.queryByRole("button", { name: "Continue with Discord" })).toBeNull();
});

test("keeps a quiet Discord retry after an unverified email", async () => {
  const { onContinue } = renderView({
    kind: "signIn",
    invite: INVITE,
    problem: Option.some("unverifiedEmail"),
    remedy: "emailCode",
    starting: false,
    signedIn: false,
  });

  expect(screen.getByRole("link", { name: "Sign in with an email code" })).toBeTruthy();
  await fireEvent.click(screen.getByRole("button", { name: "Continue with Discord" }));
  expect(onContinue).toHaveBeenCalledOnce();
});

test("shows what is waiting and joins on click", async () => {
  const { onJoin } = renderView({
    kind: "match",
    invite: INVITE,
    match: MATCH,
    claiming: false,
    failure: Option.none(),
  });

  expect(
    screen.getByRole("heading", { name: "Your 214 messages and 2 circles are waiting" }),
  ).toBeTruthy();
  expect(screen.getByRole("list", { name: "Circles you'll join" }).children).toHaveLength(2);
  await fireEvent.click(screen.getByRole("button", { name: "Join Acme" }));
  expect(onJoin).toHaveBeenCalledOnce();
});

test("locks the join button while claiming and reports a failure", () => {
  renderView({
    kind: "match",
    invite: INVITE,
    match: MATCH,
    claiming: true,
    failure: Option.some("failed"),
  });

  expect(screen.getByRole("button", { name: "Joining Acme…" }).hasAttribute("disabled")).toBe(true);
  expect(screen.getByRole("alert").textContent).toBe("Couldn't join Acme. Try again.");
});

test("tells a visitor who is not on the list whom to ask", async () => {
  const { onUseDifferentAccount } = renderView({
    kind: "notOnList",
    invite: INVITE,
    adminName: "Maya",
  });

  expect(screen.getByRole("heading", { name: "Maya hasn't added you yet" })).toBeTruthy();
  await fireEvent.click(screen.getByRole("button", { name: "Use a different account" }));
  expect(onUseDifferentAccount).toHaveBeenCalledOnce();
});

test("offers a retry when the link could not load", async () => {
  const { onRetry } = renderView({ kind: "loadFailed" });

  await fireEvent.click(screen.getByRole("button", { name: "Try again" }));
  expect(onRetry).toHaveBeenCalledOnce();
});

test("asks a member without Discord to link it or head into the workspace", async () => {
  const { onContinue, onEnterWorkspace } = renderView({
    kind: "memberNoDiscord",
    invite: INVITE,
    organizationId: "org-acme",
    problem: Option.none(),
    remedy: "discord",
    linking: false,
  });

  expect(screen.getByRole("heading", { name: "You're already in Acme" })).toBeTruthy();
  expect(screen.queryByRole("button", { name: "Use a different account" })).toBeNull();
  await fireEvent.click(screen.getByRole("button", { name: "Link Discord" }));
  expect(onContinue).toHaveBeenCalledOnce();
  await fireEvent.click(screen.getByRole("button", { name: "Go to Acme" }));
  expect(onEnterWorkspace).toHaveBeenCalledExactlyOnceWith("org-acme");
});

test("lets a member whose Discord belongs to another account switch accounts", async () => {
  const { onUseDifferentAccount } = renderView({
    kind: "memberNoDiscord",
    invite: INVITE,
    organizationId: "org-acme",
    problem: Option.some("discordTaken"),
    remedy: "differentAccount",
    linking: false,
  });

  expect(screen.getByRole("alert").textContent).toContain(
    "This Discord account is already linked to another Reintersect account.",
  );
  expect(screen.queryByRole("button", { name: "Link Discord" })).toBeNull();
  expect(screen.getByRole("button", { name: "Go to Acme" })).toBeTruthy();
  await fireEvent.click(screen.getByRole("button", { name: "Use a different account" }));
  expect(onUseDifferentAccount).toHaveBeenCalledOnce();
});

test("brings a member's waiting messages over or lets them head in without", async () => {
  const { onJoin, onEnterWorkspace } = renderView({
    kind: "memberMatch",
    invite: INVITE,
    match: MATCH,
    organizationId: "org-acme",
    claiming: false,
    failure: Option.none(),
  });

  expect(screen.getByRole("heading", { name: "Your 214 messages are waiting" })).toBeTruthy();
  expect(screen.queryByRole("list", { name: "Circles you'll join" })).toBeNull();
  expect(screen.queryByRole("button", { name: "Join Acme" })).toBeNull();
  expect(screen.queryByRole("button", { name: "Use a different account" })).toBeNull();
  await fireEvent.click(screen.getByRole("button", { name: "Bring my messages over" }));
  expect(onJoin).toHaveBeenCalledOnce();
  await fireEvent.click(screen.getByRole("button", { name: "Go to Acme" }));
  expect(onEnterWorkspace).toHaveBeenCalledExactlyOnceWith("org-acme");
});

test("keeps the way out when bringing messages over fails", () => {
  renderView({
    kind: "memberMatch",
    invite: INVITE,
    match: MATCH,
    organizationId: "org-acme",
    claiming: false,
    failure: Option.some("failed"),
  });

  expect(screen.getByRole("alert").textContent).toBe(
    "Couldn't bring your messages over. Try again.",
  );
  expect(screen.getByRole("button", { name: "Bring my messages over" })).toBeTruthy();
  expect(screen.getByRole("button", { name: "Go to Acme" })).toBeTruthy();
});

test("locks the member's button while bringing messages over", () => {
  renderView({
    kind: "memberMatch",
    invite: INVITE,
    match: MATCH,
    organizationId: "org-acme",
    claiming: true,
    failure: Option.none(),
  });

  expect(
    screen.getByRole("button", { name: "Bringing your messages over…" }).hasAttribute("disabled"),
  ).toBe(true);
  expect(screen.getByRole("button", { name: "Go to Acme" }).hasAttribute("disabled")).toBe(true);
});

test("sends a member with nothing to bring into the workspace, recording the link", async () => {
  const { onClaimThenEnter, onJoin } = renderView({
    kind: "memberNothingWaiting",
    invite: INVITE,
    match: { ...MATCH, messageCount: 0, circles: [] },
    organizationId: "org-acme",
    opening: false,
  });

  expect(screen.getByRole("heading", { name: "You're already in Acme" })).toBeTruthy();
  expect(screen.getByText("There's nothing from Discord to bring over.")).toBeTruthy();
  expect(screen.queryByRole("button", { name: "Bring my messages over" })).toBeNull();
  await fireEvent.click(screen.getByRole("button", { name: "Go to Acme" }));
  expect(onClaimThenEnter).toHaveBeenCalledExactlyOnceWith("org-acme");
  expect(onJoin).not.toHaveBeenCalled();
});

test("drops the join button when billing blocks it and offers a way out", () => {
  renderView({
    kind: "match",
    invite: INVITE,
    match: MATCH,
    claiming: false,
    failure: Option.some("unpaid"),
  });

  expect(screen.getByRole("alert").textContent).toContain("Ask Maya to check billing.");
  expect(screen.queryByRole("button", { name: "Join Acme" })).toBeNull();
  expect(screen.getByRole("link", { name: "Go to Reintersect" }).getAttribute("href")).toBe("/");
});
