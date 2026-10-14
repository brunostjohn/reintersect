import type { PersonConversation } from "$lib/hooks";
import { cleanup, fireEvent, render, screen } from "@testing-library/svelte";
import { beforeEach, describe, expect, it, vi } from "vitest";
import DmTopbarMenuHarness from "./DmTopbarMenuHarness.test.svelte";

interface NamedQuery {
  readonly name: string;
}

interface MutationOptions {
  readonly mutator: (args: unknown) => unknown;
}

const PERSON_ID = "member-2";

const mocks = vi.hoisted(() => ({
  conversation: undefined as unknown,
  mutate: vi.fn((_mutation: unknown) => ({
    client: Promise.resolve({ type: "success" as const }),
    server: Promise.resolve({ type: "success" as const }),
  })),
}));

vi.mock("$app/navigation", () => ({ goto: vi.fn(), preloadCode: vi.fn() }));

vi.mock("$app/paths", () => ({ resolve: (path: string) => path }));

vi.mock("$app/state", () => ({
  page: { url: new URL("http://localhost/"), state: {} },
}));

vi.mock("$lib/components/zero", () => ({
  useZero: () => ({ mutate: mocks.mutate }),
  useZeroQuery: (query: () => NamedQuery | undefined) => ({
    get current() {
      const name = query()?.name;

      if (name === "people.person") {
        return { id: PERSON_ID, user: { name: "Fabia Becaus", firstName: "Fabia" } };
      }

      return name === "people.conversation" ? mocks.conversation : undefined;
    },
  }),
  useZeroMutation: (options: () => MutationOptions) => ({
    isPending: false,
    isPendingFor: () => false,
    mutate: (args: unknown) => {
      mocks.mutate(options().mutator(args));

      return Promise.resolve();
    },
  }),
}));

vi.mock("@reintersect/zero", () => ({
  queries: {
    favourites: { mine: () => ({ name: "favourites.mine" }) },
    people: {
      person: () => ({ name: "people.person" }),
      conversation: () => ({ name: "people.conversation" }),
      myPeople: () => ({ name: "people.myPeople" }),
    },
  },
  mutators: {
    favourite: { add: "favourite.add", remove: "favourite.remove", reorder: "favourite.reorder" },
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

const openMenu = async () => {
  render(DmTopbarMenuHarness, { props: { partnerId: PERSON_ID } });
  await fireEvent.click(screen.getByRole("button", { name: "Actions for Fabia Becaus" }));
  await screen.findByRole("menuitem", { name: "Copy link" });

  return screen
    .getAllByRole("menuitem")
    .map((item) => item.textContent?.replace(/\s+/gu, " ").trim());
};

beforeEach(() => {
  cleanup();
  mocks.mutate.mockClear();
  mocks.conversation = conversation();
});

describe("DmTopbarMenu", () => {
  it("offers the same actions as the person's row in the sidebar", async () => {
    expect(await openMenu()).toEqual([
      "Add to favorites",
      "Pin to sidebar",
      "Copy link",
      "Mark as unread",
      "Mute",
    ]);
  });

  it("offers the same actions before the two of you have messaged", async () => {
    mocks.conversation = undefined;

    expect(await openMenu()).toEqual([
      "Add to favorites",
      "Pin to sidebar",
      "Copy link",
      "Mark as unread",
      "Mute",
    ]);
  });

  it("offers Mark as read and Unmute on an unread, muted conversation", async () => {
    mocks.conversation = conversation({ unreadCount: 2, notificationsMutedAt: 1 });

    expect(await openMenu()).toEqual([
      "Add to favorites",
      "Pin to sidebar",
      "Copy link",
      "Mark as read",
      expect.stringMatching(/^Unmute ?Muted until you turn it back on$/u),
    ]);
  });

  it("says when a timed mute ends", async () => {
    mocks.conversation = conversation({
      notificationsMutedAt: Date.now() - 60_000,
      notificationsMutedUntil: Date.now() + 60 * 60_000,
    });

    const items = await openMenu();

    expect(items.at(-1)).toMatch(/^Unmute ?Muted until \d{1,2}:\d{2}\s[AP]M$/u);
  });

  it("offers Mute again once a timed mute has ended", async () => {
    mocks.conversation = conversation({
      notificationsMutedAt: Date.now() - 2 * 60 * 60_000,
      notificationsMutedUntil: Date.now() - 60_000,
    });

    expect((await openMenu()).at(-1)).toBe("Mute");
  });

  it("mutes the conversation with this person for a chosen duration", async () => {
    await openMenu();
    await fireEvent.click(screen.getByRole("menuitem", { name: "Mute" }));
    await fireEvent.click(await screen.findByRole("menuitem", { name: "For 8 hours" }));

    expect(mocks.mutate).toHaveBeenCalledExactlyOnceWith({
      mutator: "message.mute",
      args: { fromMemberId: PERSON_ID, conversationId: expect.any(String), preset: "eight_hours" },
    });
  });

  it("unmutes from the muted item", async () => {
    mocks.conversation = conversation({ notificationsMutedAt: 1 });

    await openMenu();
    await fireEvent.click(screen.getByRole("menuitem", { name: /^Unmute/u }));

    expect(mocks.mutate).toHaveBeenCalledExactlyOnceWith({
      mutator: "message.unmute",
      args: { fromMemberId: PERSON_ID },
    });
  });
});
