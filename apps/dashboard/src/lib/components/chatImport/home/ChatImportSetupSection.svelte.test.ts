import type { ChatImportRow } from "$lib/components/chatImport/types";
import type { HomeSetupChecklist } from "$lib/components/setup";
import type { ChatImportHomeState } from "./chatImportHome.svelte";
import type { HomeCardView } from "./importStage";
import type { HomeCardDoneView } from "./types";
import { cleanup, fireEvent, render, screen } from "@testing-library/svelte";
import { Option } from "effect";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import ChatImportSetupSection from "./ChatImportSetupSection.svelte";
import HomeSetupWithChatImport from "./HomeSetupWithChatImport.svelte";
import { HOME_CARD_TITLES } from "./homeCopy";

const mocks = vi.hoisted(() => ({
  capture: vi.fn(),
  dismissImport: vi.fn(),
  dismissChecklist: vi.fn(),
}));

vi.mock("$app/paths", () => ({ resolve: (path: string) => path }));
vi.mock("$lib/analytics", () => ({ analytics: { capture: mocks.capture } }));

Element.prototype.animate = () => ({ cancel: vi.fn(), finished: Promise.resolve() }) as never;

const DONE: HomeCardDoneView = {
  kind: "done",
  provider: "slack",
  historySource: "export",
  messages: 5,
  conversations: 2,
  files: 0,
  customEmoji: 0,
  customEmojiSkipped: 0,
  dmMessages: 0,
  dmConversations: 0,
  memories: 12,
  remembering: null,
  channelsFolded: 0,
  windowDays: 90,
};

const IMPORTING: HomeCardView = {
  kind: "importing",
  provider: "slack",
  messages: 640,
  threads: 41,
};

const CIRCLES = [{ id: "team-eng", slug: "engineering", name: "Engineering", emoji: "🛠️" }];

const ITEMS = [
  { id: "plan", label: "Connect your plan", hint: "", href: "/", part: "act", done: false },
  { id: "decision", label: "Create a decision", hint: "", href: "/", part: "decide", done: true },
] as const;

const fakeHome = (view: HomeCardView | null) =>
  ({
    row: { id: "import-1", provider: view?.provider ?? "slack" } as ChatImportRow,
    view,
    doneView: view?.kind === "done" ? view : null,
    archiveCircles: CIRCLES,
    actions: {
      dismiss: mocks.dismissImport,
      isPending: () => false,
      retryNeedsReconnect: Option.none(),
    },
    dismiss: () => {
      if (view?.kind === "done" || view?.kind === "failed") mocks.dismissImport("import-1");
    },
  }) as unknown as ChatImportHomeState;

const fakeChecklist = (visible: boolean): HomeSetupChecklist => ({
  ready: visible,
  settled: true,
  visible,
  workspaceName: "Acme",
  items: ITEMS,
  openItems: ITEMS.filter(({ done }) => !done),
  doneCount: 1,
  total: 2,
  dismiss: mocks.dismissChecklist,
  select: vi.fn(),
  skip: vi.fn(),
});

const setPhone = (matches: boolean) => {
  vi.mocked(window.matchMedia).mockImplementation((query) => ({
    matches,
    media: query,
    onchange: null,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    addListener: vi.fn(),
    removeListener: vi.fn(),
    dispatchEvent: vi.fn(),
  }));
};

const section = (name: string = HOME_CARD_TITLES.done) => screen.queryByRole("region", { name });

const setupCard = () => screen.queryByRole("region", { name: /Set up Acme/u });

beforeEach(() => {
  vi.clearAllMocks();
  setPhone(false);
});

afterEach(cleanup);

test("shows the finished import with its summary and archive links", async () => {
  render(ChatImportSetupSection, { props: { home: fakeHome(DONE) } });

  expect(section()?.textContent).toMatch(/5 messages/u);
  expect(section()?.querySelector("h3")?.id).toBe("slack-import-home-title");
  expect(screen.queryByRole("button")).toBeNull();

  await fireEvent.click(screen.getByRole("link", { name: /Engineering/u }));

  expect(mocks.capture).toHaveBeenCalledWith("import_archive_opened", {
    provider: "slack",
    source: "home_card",
  });
});

test("collapses to one row on a phone and expands on tap", async () => {
  setPhone(true);
  render(ChatImportSetupSection, { props: { home: fakeHome(DONE) } });

  const toggle = screen.getByRole("button", { name: HOME_CARD_TITLES.done });

  expect(toggle.getAttribute("aria-expanded")).toBe("false");
  expect(section()?.textContent).not.toMatch(/5 messages/u);

  await fireEvent.click(toggle);

  expect(toggle.getAttribute("aria-expanded")).toBe("true");
  expect(section()?.textContent).toMatch(/5 messages/u);
});

test("renders nothing without an import", () => {
  render(ChatImportSetupSection, { props: { home: fakeHome(null) } });

  expect(section()).toBeNull();
  expect(screen.queryByTestId("chatImportHomeCard")).toBeNull();
});

test("shows a running import with its progress and no skip control", () => {
  render(ChatImportSetupSection, { props: { home: fakeHome(IMPORTING) } });

  const running = section(HOME_CARD_TITLES.importing);

  expect(running?.textContent).toMatch(/640 messages/u);
  expect(running?.querySelector("h3")?.id).toBe("slack-import-home-title");
  expect(screen.queryByRole("button", { name: "Skip history" })).toBeNull();
});

test("starts collapsed on a phone while the import is still running", () => {
  setPhone(true);
  render(ChatImportSetupSection, { props: { home: fakeHome(IMPORTING) } });

  const toggle = screen.getByRole("button", { name: HOME_CARD_TITLES.importing });

  expect(toggle.getAttribute("aria-expanded")).toBe("false");
  expect(section(HOME_CARD_TITLES.importing)?.textContent).not.toMatch(/640 messages/u);
});

test("keeps the plain hide control while the import is still running", async () => {
  render(HomeSetupWithChatImport, {
    props: { checklist: fakeChecklist(true), home: fakeHome(IMPORTING) },
  });

  expect(setupCard()?.contains(section(HOME_CARD_TITLES.importing))).toBe(true);
  expect(screen.queryByRole("button", { name: "Hide Slack import and setup" })).toBeNull();

  await fireEvent.click(screen.getByRole("button", { name: "Hide setup" }));

  expect(mocks.dismissChecklist).toHaveBeenCalledOnce();
  expect(mocks.dismissImport).not.toHaveBeenCalled();
});

test("folds the finished import into the setup card behind its single hide control", async () => {
  render(HomeSetupWithChatImport, {
    props: { checklist: fakeChecklist(true), home: fakeHome(DONE) },
  });

  expect(setupCard()?.contains(section())).toBe(true);
  expect(screen.getAllByRole("button", { name: /^Hide/u })).toHaveLength(1);
  expect(screen.getByText("1 of 2")).not.toBeNull();

  await fireEvent.click(screen.getByRole("button", { name: "Hide Slack import and setup" }));

  expect(mocks.dismissChecklist).toHaveBeenCalledOnce();
  expect(mocks.dismissImport).toHaveBeenCalledWith("import-1");
});

test("falls back to the standalone card when the setup card is not showing", async () => {
  render(HomeSetupWithChatImport, {
    props: { checklist: fakeChecklist(false), home: fakeHome(DONE) },
  });

  expect(setupCard()).toBeNull();
  expect(section()?.textContent).toMatch(/5 messages/u);

  await fireEvent.click(screen.getByRole("button", { name: "Hide Slack import" }));

  expect(mocks.dismissImport).toHaveBeenCalledWith("import-1");
});

const DISCORD_DONE: HomeCardDoneView = { ...DONE, provider: "discord", historySource: "server" };

test("names Discord on a finished Discord import and opens its archive", async () => {
  render(HomeSetupWithChatImport, {
    props: { checklist: fakeChecklist(true), home: fakeHome(DISCORD_DONE) },
  });

  expect(section("Your Discord history is here")?.textContent).toMatch(/5 messages/u);

  await fireEvent.click(screen.getByRole("link", { name: /Engineering/u }));

  expect(mocks.capture).toHaveBeenCalledWith("import_archive_opened", {
    provider: "discord",
    source: "home_card",
  });

  await fireEvent.click(screen.getByRole("button", { name: "Hide Discord import and setup" }));

  expect(mocks.dismissImport).toHaveBeenCalledWith("import-1");
});
