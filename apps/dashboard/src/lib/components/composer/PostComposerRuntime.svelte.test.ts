// @vitest-environment jsdom

import type { ReintersectMentionOptions } from "$lib/mentions/reintersectMention.svelte";
import type { ResolvedComposerSource } from "./types";
import { m } from "@reintersect/copy/messages";
import { cleanup, render, screen } from "@testing-library/svelte";
import { flushSync } from "svelte";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import PostComposerRuntime from "./PostComposerRuntime.svelte";

const { CHAT_TEAM_ID, CONNECTED_TEAM_ID, ENDED_TEAM_ID, LOADING_TEAM_ID, LOCAL_TEAM_ID } =
  vi.hoisted(() => ({
    CHAT_TEAM_ID: "team-chat",
    CONNECTED_TEAM_ID: "team-connected",
    ENDED_TEAM_ID: "team-ended",
    LOADING_TEAM_ID: "team-loading",
    LOCAL_TEAM_ID: "team-local",
  }));

interface RuntimeState {
  teamId: string | null;
  mentioned: boolean;
}

interface RuntimeCircleOptions {
  source?: ResolvedComposerSource;
  circles?: ReadonlyArray<unknown>;
  chatCircleIds?: ReadonlyArray<string>;
  circlesSettled?: boolean;
}

const mocks = vi.hoisted(() => ({
  connectionTeamId: undefined as (() => string | undefined) | undefined,
  rosterTeamId: undefined as (() => string | null | undefined) | undefined,
  mention: undefined as ReintersectMentionOptions | undefined,
  state: { teamId: null, mentioned: false } as RuntimeState,
}));

vi.mock("@reintersect/tiptap-svelte", () => ({
  createTiptap: () => ({
    derived: () => ({ current: false }),
    focus: vi.fn(),
    getJSON: () => ({ type: "doc", content: [] }),
    isBlank: true,
    isFocused: false,
  }),
  getDocStatus: () => ({ isEmpty: true, ready: false }),
  setIntegrationInsertTarget: () => undefined,
}));
vi.mock("@reintersect/ui", () => ({
  AlertDialog: {},
  IsPhone: class MockIsPhone {
    current = false;
  },
}));
vi.mock("$lib/components/authGuard/context", () => ({ useAuthContext: () => ({}) }));
vi.mock("$lib/components/composer/beforePost", () => ({
  BeforePostStrip: () => undefined,
  draftText: () => "",
  useBeforePost: () => ({ settled: true, state: undefined, query: "", dismiss: vi.fn() }),
}));
vi.mock(
  "$lib/components/composer/ComposerFrame.svelte",
  () => import("./ComposerFrameTestStub.svelte"),
);
vi.mock("$lib/components/composer/composerPersistence.svelte", () => ({
  createComposerPersistence: () => ({
    get teamId() {
      return mocks.state.teamId;
    },
    set teamId(teamId: string | null) {
      mocks.state.teamId = teamId;
    },
    saveAsDraft: undefined,
  }),
  getComposerSeed: () => undefined,
}));
vi.mock("$lib/components/composer/SimilarConversations.svelte", () => ({
  default: () => undefined,
}));
vi.mock("$lib/components/composer/similarConversationsSearch.svelte", () => ({
  createSimilarConversationsSearch: () => ({ hits: [], outcome: undefined, refreshFailed: false }),
}));
vi.mock("$lib/components/composer/usePostComposerSession.svelte", () => ({
  usePostComposerSession: () => ({ primaryPending: false, promptOpen: false }),
}));
vi.mock("$lib/components/connect/circleConnection.svelte", () => ({
  useCircleConnection: (teamId: () => string | undefined) => {
    mocks.connectionTeamId = teamId;

    return {
      get identity() {
        const id = teamId();
        if (id === CONNECTED_TEAM_ID) return { live: true };
        if (id === ENDED_TEAM_ID) return { live: false };
        return undefined;
      },
      get complete() {
        return teamId() !== LOADING_TEAM_ID;
      },
    };
  },
}));
vi.mock("$lib/components/mentionShareGate", () => ({
  MentionShareGate: () => undefined,
  useMentionShareGate: () => ({ guard: vi.fn() }),
}));
vi.mock("$lib/hooks", () => ({ useMemoryExtrasFeature: () => ({ current: false }) }));
vi.mock("$lib/utils", () => ({ testIdProps: () => ({}) }));
vi.mock("$lib/mentions/rosterMentionScope.svelte", () => ({
  provideRosterMentions: (teamId: () => string | null | undefined) => {
    mocks.rosterTeamId = teamId;
  },
}));
vi.mock("$lib/mentions/reintersectMention.svelte", () => ({
  provideReintersectMention: (options: ReintersectMentionOptions) => {
    mocks.mention = options;
  },
  sealMentionPinnedItems: () => undefined,
  useReintersectMentioned: () => ({
    get current() {
      return mocks.state.mentioned;
    },
  }),
}));

const CIRCLES = [
  { team: { id: CONNECTED_TEAM_ID, name: "Launch partners" } },
  { team: { id: ENDED_TEAM_ID, name: "Old pilot" } },
  { team: { id: LOCAL_TEAM_ID, name: "Product" } },
  { team: { id: LOADING_TEAM_ID, name: "Acme pilot", external: true } },
];

const NOTICE = m.connect_composer_post_mention_notice();

const SAVED_DRAFT: ResolvedComposerSource = { type: "draft", draft: {} as never };

const renderRuntime = (
  initial: RuntimeState,
  {
    source = { type: "working" },
    circles = CIRCLES,
    chatCircleIds = [],
    circlesSettled = true,
  }: RuntimeCircleOptions = {},
) => {
  const state = $state(initial);
  mocks.state = state;

  render(PostComposerRuntime, {
    props: {
      source,
      circles: circles as never,
      chatCircleIds,
      circlesSettled,
      finalizeClose: vi.fn(),
    },
  });

  return state;
};

const reintersectHidden = () => {
  if (!mocks.mention) throw new Error("The composer did not provide the Reintersect mention");

  return mocks.mention.hidden?.() ?? false;
};

beforeEach(() => {
  mocks.connectionTeamId = undefined;
  mocks.rosterTeamId = undefined;
  mocks.mention = undefined;
});

afterEach(() => cleanup());

describe("PostComposerRuntime @Reintersect mention", () => {
  it("hides Reintersect from a conversation headed for a connected circle", () => {
    renderRuntime({ teamId: CONNECTED_TEAM_ID, mentioned: false });

    expect(mocks.mention?.surface).toBe("conversation");
    expect(mocks.connectionTeamId?.()).toBe(CONNECTED_TEAM_ID);
    expect(reintersectHidden()).toBe(true);
  });

  it("offers Reintersect in a circle that is not connected", () => {
    renderRuntime({ teamId: LOCAL_TEAM_ID, mentioned: false });

    expect(mocks.connectionTeamId?.()).toBe(LOCAL_TEAM_ID);
    expect(reintersectHidden()).toBe(false);
  });

  it("offers Reintersect in a circle whose connection is no longer live", () => {
    renderRuntime({ teamId: ENDED_TEAM_ID, mentioned: false });

    expect(reintersectHidden()).toBe(false);
  });

  it("hides Reintersect in an external circle while its connection is still loading", () => {
    renderRuntime({ teamId: LOADING_TEAM_ID, mentioned: false });

    expect(mocks.connectionTeamId?.()).toBe(LOADING_TEAM_ID);
    expect(reintersectHidden()).toBe(true);
  });

  it("offers Reintersect before a circle is picked", () => {
    renderRuntime({ teamId: null, mentioned: false });

    expect(mocks.connectionTeamId?.()).toBeUndefined();
    expect(reintersectHidden()).toBe(false);
  });
});

describe("PostComposerRuntime roster mentions", () => {
  it("offers the roster of the circle the post goes to and follows the circle picker", () => {
    const state = renderRuntime({ teamId: CONNECTED_TEAM_ID, mentioned: false });

    expect(mocks.rosterTeamId?.()).toBe(CONNECTED_TEAM_ID);

    flushSync(() => {
      state.teamId = LOCAL_TEAM_ID;
    });

    expect(mocks.rosterTeamId?.()).toBe(LOCAL_TEAM_ID);
  });

  it("has no roster circle until a circle is picked", () => {
    const state = renderRuntime({ teamId: null, mentioned: false });

    expect(mocks.rosterTeamId?.()).toBeUndefined();

    flushSync(() => {
      state.teamId = CONNECTED_TEAM_ID;
    });

    expect(mocks.rosterTeamId?.()).toBe(CONNECTED_TEAM_ID);
  });
});

describe("PostComposerRuntime notice for a draft that mentions Reintersect", () => {
  it("tells the person when a draft with the mention opens in a connected circle", () => {
    renderRuntime({ teamId: CONNECTED_TEAM_ID, mentioned: true });

    expect(screen.getByText(NOTICE)).toBeTruthy();
  });

  it("shows the notice once the draft moves into a connected circle and drops it on the way back", () => {
    const state = renderRuntime({ teamId: LOCAL_TEAM_ID, mentioned: true });

    expect(screen.queryByText(NOTICE)).toBeNull();

    flushSync(() => {
      state.teamId = CONNECTED_TEAM_ID;
    });

    expect(screen.getByText(NOTICE)).toBeTruthy();

    flushSync(() => {
      state.teamId = LOCAL_TEAM_ID;
    });

    expect(screen.queryByText(NOTICE)).toBeNull();
  });

  it("drops the notice as soon as the mention is removed, without touching the draft", () => {
    const state = renderRuntime({ teamId: CONNECTED_TEAM_ID, mentioned: true });

    flushSync(() => {
      state.mentioned = false;
    });

    expect(screen.queryByText(NOTICE)).toBeNull();
  });

  it.each([
    ["a draft without the mention in a connected circle", CONNECTED_TEAM_ID, false],
    ["a draft with the mention in a circle that is not connected", LOCAL_TEAM_ID, true],
    ["a draft with the mention in a circle whose connection ended", ENDED_TEAM_ID, true],
  ] as const)("shows nothing for %s", (_label, teamId, mentioned) => {
    renderRuntime({ teamId, mentioned });

    expect(screen.queryByText(NOTICE)).toBeNull();
  });
});

describe("PostComposerRuntime circle choice", () => {
  it("moves a new conversation headed for a chat circle to the first conversations-only circle", () => {
    const state = renderRuntime(
      { teamId: CHAT_TEAM_ID, mentioned: false },
      { chatCircleIds: [CHAT_TEAM_ID] },
    );
    flushSync();

    expect(mocks.rosterTeamId?.()).toBe(CONNECTED_TEAM_ID);
    expect(state.teamId).toBe(CONNECTED_TEAM_ID);
  });

  it("waits for the circles to settle before replacing the remembered circle", () => {
    const state = renderRuntime(
      { teamId: CHAT_TEAM_ID, mentioned: false },
      { chatCircleIds: [CHAT_TEAM_ID], circlesSettled: false },
    );
    flushSync();

    expect(mocks.rosterTeamId?.()).toBe(CONNECTED_TEAM_ID);
    expect(state.teamId).toBe(CHAT_TEAM_ID);
  });

  it("picks no circle when no circle takes conversations", () => {
    const state = renderRuntime(
      { teamId: CHAT_TEAM_ID, mentioned: false },
      { circles: [], chatCircleIds: [CHAT_TEAM_ID] },
    );
    flushSync();

    expect(mocks.rosterTeamId?.()).toBeUndefined();
    expect(state.teamId).toBeNull();
  });

  it("keeps a conversations-only circle the person chose", () => {
    const state = renderRuntime(
      { teamId: LOCAL_TEAM_ID, mentioned: false },
      { chatCircleIds: [CHAT_TEAM_ID] },
    );
    flushSync();

    expect(mocks.rosterTeamId?.()).toBe(LOCAL_TEAM_ID);
    expect(state.teamId).toBe(LOCAL_TEAM_ID);
  });

  it("opens a saved draft from a chat circle with no circle picked and leaves the draft alone", () => {
    const state = renderRuntime(
      { teamId: CHAT_TEAM_ID, mentioned: false },
      { source: SAVED_DRAFT, chatCircleIds: [CHAT_TEAM_ID] },
    );
    flushSync();

    expect(mocks.rosterTeamId?.()).toBeUndefined();
    expect(state.teamId).toBe(CHAT_TEAM_ID);
  });
});
