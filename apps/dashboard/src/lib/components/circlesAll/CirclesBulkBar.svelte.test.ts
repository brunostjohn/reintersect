import type { StoryCircle } from "./circlesStoryFixtures";
import { m } from "@reintersect/copy/messages";
import { cleanup, fireEvent, render, within } from "@testing-library/svelte";
import { Array, Order } from "effect";
import { tick } from "svelte";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { stubPageRowsViewport } from "$lib/components/pageRows/testViewport";
import CirclesAllPlayground from "./CirclesAllPlayground.svelte";
import { storyMembership } from "./circlesStoryFixtures";

interface SentMutation {
  readonly mutatorName: string;
  readonly args: { readonly teamId?: string; readonly entryId?: string };
}

interface MutationSetup {
  readonly mutator: (args: SentMutation["args"]) => {
    readonly mutator: { readonly mutatorName: string };
  };
}

const mocks = vi.hoisted(() => ({
  flag: { value: true as boolean | undefined },
  sent: [] as SentMutation[],
}));

vi.mock("$app/navigation", () => ({ goto: vi.fn(), preloadCode: vi.fn(), replaceState: vi.fn() }));
vi.mock("$app/paths", () => ({ resolve: (path: string) => path }));
vi.mock("$app/state", () => ({
  page: {
    url: new URL("http://localhost/circles/all"),
    state: {},
    route: { id: "/(app)/circles/all" },
    params: {},
  },
}));
vi.mock("$lib/analytics", () => ({ analytics: { capture: vi.fn() } }));
vi.mock("$lib/hooks/useCircleChatFlag.svelte", () => ({
  useCircleChatFlag: () => ({
    resolved: true,
    get flagValue() {
      return mocks.flag.value;
    },
  }),
}));
vi.mock("$lib/components/zero", async (importOriginal) => ({
  ...(await importOriginal<typeof import("$lib/components/zero")>()),
  useZeroMutation: (setup: () => MutationSetup) => ({
    isPending: false,
    isPendingFor: () => false,
    mutate: (args: SentMutation["args"]) => {
      mocks.sent.push({ mutatorName: setup().mutator(args).mutator.mutatorName, args });

      return Promise.resolve();
    },
  }),
}));

stubPageRowsViewport();

const STUDIO: StoryCircle = { slug: "studio", name: "Studio", emoji: "🎬" };
const MINUTES: StoryCircle = { slug: "minutes", name: "Minutes", emoji: "🗒", kind: "posts" };
const CIRCLES = [STUDIO, MINUTES];

const markEveryCircleRead = async () => {
  const view = render(CirclesAllPlayground, { circles: CIRCLES });
  await tick();

  await fireEvent.click(view.getByTestId("circlesSelectToggle"));
  await Promise.all(
    CIRCLES.map(({ name }) =>
      fireEvent.click(view.getByRole("checkbox", { name: m.circles_all_select_circle({ name }) })),
    ),
  );
  await fireEvent.click(
    within(view.getByTestId("circlesBulkBar")).getByRole("button", {
      name: m.circles_all_bulk_mark_read(),
    }),
  );
};

const sentTo = (mutatorName: string) =>
  mocks.sent.filter((call) => call.mutatorName === mutatorName).map(({ args }) => args);

const circlesMarkedRead = () =>
  Array.sort(
    sentTo("teamMember.markAllActivityRead").map(({ teamId }) => teamId ?? ""),
    Order.string,
  );

beforeEach(() => {
  mocks.flag.value = true;
  mocks.sent.length = 0;
  vi.stubGlobal(
    "IntersectionObserver",
    class IntersectionObserverStub {
      observe() {}
      disconnect() {}
    },
  );
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  localStorage.clear();
});

describe("bulk mark read", () => {
  it("also reads the chat of a chat circle, and never of a conversations-only circle", async () => {
    await markEveryCircleRead();

    expect(circlesMarkedRead()).toEqual(["team-minutes", "team-studio"]);
    expect(sentTo("circleChat.markRead")).toEqual([
      { teamId: "team-studio", entryId: storyMembership(STUDIO).team.head.latestStreamEntryId },
    ]);
  });

  it.each([{ flagValue: false }, { flagValue: undefined }])(
    "marks every circle read the earlier way alone with the chat flag $flagValue",
    async ({ flagValue }) => {
      mocks.flag.value = flagValue;

      await markEveryCircleRead();

      expect(circlesMarkedRead()).toEqual(["team-minutes", "team-studio"]);
      expect(sentTo("circleChat.markRead")).toEqual([]);
    },
  );
});
