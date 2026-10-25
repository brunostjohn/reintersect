import type { PersonConversation } from "$lib/hooks";
import { cleanup, fireEvent, render, screen } from "@testing-library/svelte";
import { beforeEach, describe, expect, it, onTestFinished, vi } from "vitest";
import PersonItem from "$lib/components/ui/sidebar/people/PersonItem.svelte";

const mutate = vi.fn((_mutation: unknown) => ({
  client: Promise.resolve({ type: "success" as const }),
  server: Promise.resolve({ type: "success" as const }),
}));

vi.mock("$app/navigation", () => ({ goto: vi.fn(), preloadCode: vi.fn() }));

vi.mock("$app/paths", () => ({ resolve: (path: string) => path }));

vi.mock("$app/state", () => ({
  page: { url: new URL("http://localhost/"), state: {} },
}));

interface MutationOptions {
  readonly mutator: (args: unknown) => unknown;
}

vi.mock("$lib/components/zero", () => ({
  useZero: () => ({ mutate }),
  useZeroQuery: () => ({ current: undefined }),
  useZeroMutation: (options: () => MutationOptions) => ({
    isPending: false,
    isPendingFor: () => false,
    mutate: (args: unknown) => {
      mutate(options().mutator(args));

      return Promise.resolve();
    },
  }),
}));

vi.mock("$lib/stores/idle.svelte", () => ({ useIsIdle: () => ({ current: false }) }));

vi.mock("@reintersect/zero", () => ({
  queries: { favourites: { mine: vi.fn() }, people: { person: vi.fn() } },
  mutators: {
    message: {
      readMessages: (args: { fromMemberId: string }) => ({
        mutator: "message.readMessages",
        args,
      }),
      markUnread: (args: { fromMemberId: string; conversationId: string }) => ({
        mutator: "message.markUnread",
        args,
      }),
      mute: (args: { fromMemberId: string; conversationId: string }) => ({
        mutator: "message.mute",
        args,
      }),
      unmute: (args: { fromMemberId: string }) => ({ mutator: "message.unmute", args }),
    },
    notifications: {
      markReadByReadKey: (args: { readKey: string }) => ({
        mutator: "notifications.markReadByReadKey",
        args,
      }),
    },
  },
}));

const PERSON_ID = "member-2";

const USER = {
  id: "user-2",
  firstName: "Fabia",
  lastName: "Becaus",
  name: "Fabia Becaus",
  image: null,
} as never;

const conversation = (overrides: Partial<PersonConversation> = {}): PersonConversation =>
  ({
    id: "conversation-1",
    fromMemberId: PERSON_ID,
    toMemberId: "member-me",
    lastReadMessageId: null,
    unreadCount: 0,
    messageCount: 3,
    eventCount: 3,
    markedUnreadAt: null,
    notificationsMutedAt: null,
    notificationsMutedUntil: null,
    createdAt: 1,
    updatedAt: 1,
    ...overrides,
  }) as PersonConversation;

const renderItem = (row: PersonConversation | undefined, timeZone: string | null = null) =>
  render(PersonItem, { props: { id: PERSON_ID, user: USER, conversation: row, timeZone } });

const openMenu = async () => {
  await fireEvent.click(screen.getByRole("button", { name: "Actions for Fabia Becaus" }));

  return screen.findByRole("menuitem", { name: "Copy link" });
};

const clickMenuItem = async (name: string) => {
  await openMenu();
  await fireEvent.click(await screen.findByRole("menuitem", { name }));
};

beforeEach(() => {
  cleanup();
  mutate.mockClear();
});

describe("PersonItem", () => {
  it("links the row to the person's conversation", () => {
    renderItem(undefined);

    expect(screen.getByTestId("personButton").getAttribute("href")).toBe(`/people/${PERSON_ID}`);
    expect(screen.queryByText("Marked unread")).toBeNull();
  });

  it("shows the unread count as a numeric badge", () => {
    renderItem(conversation({ unreadCount: 4 }));

    expect(screen.queryByText("4")).not.toBeNull();
    expect(
      screen.getByTestId("personButton").closest("li")?.getAttribute("data-sidebar-unread"),
    ).toBe("true");
    expect(screen.queryByText("Marked unread")).toBeNull();
  });

  it("shows the local time of a person in another zone", () => {
    renderItem(undefined, "Asia/Tokyo");

    expect(screen.getByTitle("Local time").textContent).toMatch(/\d/);
  });

  it("shows no time for a person without a zone", () => {
    renderItem(undefined);

    expect(screen.queryByTitle("Local time")).toBeNull();
  });

  it("shows a dot when the conversation was marked unread by hand", () => {
    renderItem(conversation({ markedUnreadAt: 1000 }));

    expect(screen.queryByText("Marked unread")).not.toBeNull();
  });

  it("marks a read conversation unread from the menu", async () => {
    renderItem(conversation());

    await clickMenuItem("Mark as unread");

    expect(mutate).toHaveBeenCalledTimes(1);
    expect(mutate).toHaveBeenCalledWith({
      mutator: "message.markUnread",
      args: { fromMemberId: PERSON_ID, conversationId: expect.any(String) },
    });
  });

  it("marks an unread conversation read and clears its notifications", async () => {
    renderItem(conversation({ unreadCount: 2 }));

    await clickMenuItem("Mark as read");

    expect(mutate).toHaveBeenCalledWith({
      mutator: "message.readMessages",
      args: { fromMemberId: PERSON_ID },
    });
    expect(mutate).toHaveBeenCalledWith({
      mutator: "notifications.markReadByReadKey",
      args: { readKey: `conversation::${PERSON_ID}` },
    });
  });

  it("offers mark as read for a hand-marked unread conversation without a row count", async () => {
    renderItem(conversation({ markedUnreadAt: 1000 }));

    await clickMenuItem("Mark as read");

    expect(mutate).toHaveBeenCalledWith({
      mutator: "message.readMessages",
      args: { fromMemberId: PERSON_ID },
    });
  });

  it("mutes for an hour from the menu when a conversation row is missing", async () => {
    renderItem(undefined);

    await clickMenuItem("Mute");
    await fireEvent.click(await screen.findByRole("menuitem", { name: "For 1 hour" }));

    expect(mutate).toHaveBeenCalledTimes(1);
    expect(mutate).toHaveBeenCalledWith({
      mutator: "message.mute",
      args: { fromMemberId: PERSON_ID, conversationId: expect.any(String), preset: "one_hour" },
    });
  });

  it("drops the muted icon once a timed mute has ended", () => {
    renderItem(
      conversation({
        notificationsMutedAt: Date.now() - 2 * 60 * 60_000,
        notificationsMutedUntil: Date.now() - 60_000,
      }),
    );

    expect(screen.queryByLabelText("Notifications muted")).toBeNull();
  });

  it("shows the muted icon and unmutes from the menu", async () => {
    renderItem(
      conversation({ notificationsMutedAt: 1000, notificationsMutedUntil: Date.now() + 60_000 }),
    );

    expect(screen.queryByLabelText("Notifications muted")).not.toBeNull();

    await openMenu();
    await fireEvent.click(await screen.findByRole("menuitem", { name: /^Unmute/u }));

    expect(mutate).toHaveBeenCalledTimes(1);
    expect(mutate).toHaveBeenCalledWith({
      mutator: "message.unmute",
      args: { fromMemberId: PERSON_ID },
    });
  });

  it("leads the menu with Open in new tab, which opens the conversation in a new tab", async () => {
    const open = vi.spyOn(window, "open").mockReturnValue(null);
    onTestFinished(() => open.mockRestore());
    renderItem(undefined);

    await openMenu();
    const [first] = screen.getAllByRole("menuitem");

    expect(first?.textContent?.trim()).toBe("Open in new tab");

    if (first) await fireEvent.click(first);

    expect(open).toHaveBeenCalledExactlyOnceWith(
      new URL(`/people/${PERSON_ID}`, window.location.origin),
      "_blank",
      "noopener",
    );
  });
});
