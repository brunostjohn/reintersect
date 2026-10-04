import { Option } from "effect";
import { flushSync } from "svelte";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  ONBOARDING_FINISH_PATH_STORAGE_KEY,
  OnboardingFlowState,
} from "$lib/components/onboarding/useOnboardingFlow.svelte";

const mocks = vi.hoisted(() => ({
  auth: {
    memberId: "member-1",
    orgId: "org-1",
    userId: "user-1",
    usesPublicEmailDomain: false,
  },
  capture: vi.fn(),
  goto: vi.fn(() => Promise.resolve()),
  flags: {
    "slack-import": { value: true, resolved: true },
    "discord-import": { value: false, resolved: true },
  } as Record<string, { value: boolean; resolved: boolean }>,
}));

const pageState = $state({ url: new URL("https://app.reintersect.com/onboarding/you") });

vi.mock("$app/navigation", () => ({ goto: mocks.goto }));

vi.mock("$app/paths", () => ({ resolve: (path: string) => path }));

vi.mock("$app/state", () => ({
  page: {
    get url() {
      return pageState.url;
    },
  },
}));

vi.mock("$lib/analytics", () => ({ analytics: { capture: mocks.capture } }));

vi.mock("$lib/components/authGuard/context", () => ({ useAuthContext: () => mocks.auth }));

vi.mock("$lib/hooks/useFeatureFlag.svelte", () => ({
  useFeatureFlag: (name: () => string) => ({
    get flagValue() {
      return mocks.flags[name()]?.value;
    },
    get flagResolved() {
      return mocks.flags[name()]?.resolved;
    },
  }),
}));

const landOn = (pathname: string) => {
  pageState.url = new URL(`https://app.reintersect.com${pathname}`);
  flushSync();
};

interface StateOptions {
  pathname: string;
  complete?: boolean;
  memberId?: string;
  role?: string | undefined;
  sync?: boolean;
  usesPublicEmailDomain?: boolean;
  slackFlag?: boolean;
  slackFlagResolved?: boolean;
  discordFlag?: boolean;
  discordFlagResolved?: boolean;
}

const createState = ({
  pathname,
  complete = true,
  memberId = "member-1",
  role = "owner",
  sync = true,
  usesPublicEmailDomain = false,
  slackFlag = true,
  slackFlagResolved = true,
  discordFlag = false,
  discordFlagResolved = true,
}: StateOptions) => {
  landOn(pathname);
  mocks.auth.memberId = memberId;
  mocks.auth.usesPublicEmailDomain = usesPublicEmailDomain;
  mocks.flags["slack-import"] = { value: slackFlag, resolved: slackFlagResolved };
  mocks.flags["discord-import"] = { value: discordFlag, resolved: discordFlagResolved };

  let state: OnboardingFlowState | undefined;
  const cleanup = $effect.root(() => {
    state = new OnboardingFlowState();
  });

  flushSync();
  if (!state) throw new Error("Expected an onboarding flow state");

  if (sync) state.syncRole(role, complete);
  flushSync();

  return { cleanup, state };
};

beforeEach(() => {
  vi.clearAllMocks();
  vi.useRealTimers();
  sessionStorage.clear();
});

describe("OnboardingFlowState", () => {
  it("places an owner on the third step of the owner flow", () => {
    const { cleanup, state } = createState({ pathname: "/onboarding/domain" });

    expect(state.flow).toBe("owner");
    expect(state.steps).toHaveLength(7);
    expect(state.index).toBe(2);
    expect(state.isFirst).toBe(false);
    expect(state.isLast).toBe(false);
    expect(Option.getOrNull(state.current)?.slug).toBe("domain");
    cleanup();
  });

  it("omits the domain step for an owner with a public email address", () => {
    const { cleanup, state } = createState({
      pathname: "/onboarding/team",
      usesPublicEmailDomain: true,
    });

    expect(state.flow).toBe("owner");
    expect(state.steps.map((step) => step.slug)).toEqual([
      "you",
      "workspace",
      "import",
      "team",
      "plan",
      "tools",
    ]);
    expect(state.index).toBe(3);
    expect(Option.getOrNull(state.current)?.slug).toBe("team");
    cleanup();
  });

  it("moves an owner from workspace onto the domain step", () => {
    const { cleanup, state } = createState({ pathname: "/onboarding/workspace" });

    state.continue();

    expect(mocks.goto).toHaveBeenCalledExactlyOnceWith("/onboarding/domain");
    cleanup();
  });

  it("moves a public email owner directly from workspace to team without the Slack step", () => {
    const { cleanup, state } = createState({
      pathname: "/onboarding/workspace",
      usesPublicEmailDomain: true,
      slackFlag: false,
    });

    state.continue();

    expect(mocks.capture).toHaveBeenCalledExactlyOnceWith("onboarding_step_completed", {
      step: "workspace",
      flow: "owner",
      step_index: 1,
    });
    expect(mocks.goto).toHaveBeenCalledExactlyOnceWith("/onboarding/team");
    cleanup();
  });

  it.each([
    { pathname: "/onboarding/you" },
    { pathname: "/onboarding/workspace", memberId: "" },
    { pathname: "/onboarding/domain" },
    { pathname: "/onboarding/domain", slackFlag: false },
    { pathname: "/onboarding/slack", usesPublicEmailDomain: true },
    { pathname: "/onboarding/slack?from=settings" },
    { pathname: "/onboarding/import?from=settings", discordFlag: true },
    { pathname: "/onboarding/team", usesPublicEmailDomain: true, slackFlag: false },
    { pathname: "/onboarding/plan", role: "member" },
    { pathname: "/onboarding/plan", sync: false },
    { pathname: "/onboarding/join-offer" },
  ])("blocks Back at an unavailable boundary: %j", (options) => {
    const { cleanup, state } = createState(options);

    expect(state.canGoBack).toBe(false);
    state.back();

    expect(mocks.capture).not.toHaveBeenCalled();
    expect(mocks.goto).not.toHaveBeenCalled();
    cleanup();
  });

  it.each([
    { pathname: "/onboarding/team", previous: "/onboarding/slack" },
    { pathname: "/onboarding/slack", previous: "/onboarding/domain" },
    { pathname: "/onboarding/team", discordFlag: true, previous: "/onboarding/import" },
    { pathname: "/onboarding/import", discordFlag: true, previous: "/onboarding/domain" },
    { pathname: "/onboarding/slack", discordFlag: true, previous: "/onboarding/import" },
    {
      pathname: "/onboarding/discord?from=settings",
      discordFlag: true,
      previous: "/onboarding/import?from=settings",
    },
    { pathname: "/onboarding/team", slackFlag: false, previous: "/onboarding/domain" },
    { pathname: "/onboarding/team", usesPublicEmailDomain: true, previous: "/onboarding/slack" },
    { pathname: "/onboarding/tools", usesPublicEmailDomain: true, previous: "/onboarding/plan" },
    { pathname: "/onboarding/tools", role: "member", previous: "/onboarding/plan" },
  ])("allows Back between optional steps: %j", ({ previous, ...options }) => {
    const { cleanup, state } = createState(options);

    expect(state.canGoBack).toBe(true);
    state.back();

    expect(mocks.goto).toHaveBeenCalledExactlyOnceWith(previous);
    cleanup();
  });

  it("redirects a public email owner away from the domain route", () => {
    const { cleanup, state } = createState({
      pathname: "/onboarding/domain",
      usesPublicEmailDomain: true,
    });

    expect(Option.getOrNull(state.redirectTarget)).toBe("/onboarding/slack");
    expect(Option.isNone(state.current)).toBe(true);
    expect(mocks.capture).not.toHaveBeenCalled();
    cleanup();
  });

  it("reports a completed step and moves to the next one", () => {
    const { cleanup, state } = createState({ pathname: "/onboarding/domain" });

    state.continue();

    expect(mocks.capture).toHaveBeenCalledExactlyOnceWith("onboarding_step_completed", {
      step: "domain",
      flow: "owner",
      step_index: 2,
    });
    expect(mocks.goto).toHaveBeenCalledExactlyOnceWith("/onboarding/slack");
    cleanup();
  });

  it("settles a completed step only once the navigation lands", async () => {
    const navigation = Promise.withResolvers<void>();
    const { cleanup, state } = createState({ pathname: "/onboarding/domain" });
    mocks.goto.mockImplementationOnce(() => navigation.promise);

    const done = state.continue();
    const settled = vi.fn();
    void done.then(settled);

    await new Promise((drained) => setTimeout(drained, 0));
    expect(settled).not.toHaveBeenCalled();

    navigation.resolve();

    await expect(done).resolves.toBeUndefined();
    expect(settled).toHaveBeenCalledOnce();
    cleanup();
  });

  it("leaves onboarding when the last owner step is skipped", () => {
    const { cleanup, state } = createState({ pathname: "/onboarding/tools" });

    expect(state.isLast).toBe(true);

    state.skip();

    expect(mocks.capture).toHaveBeenCalledWith("onboarding_step_skipped", {
      step: "tools",
      flow: "owner",
      step_index: 6,
    });
    expect(mocks.capture).toHaveBeenCalledWith("onboarding_completed", {
      flow: "owner",
      skipped_steps: 1,
      total_steps: 7,
    });
    expect(mocks.goto).toHaveBeenCalledExactlyOnceWith("/");
    cleanup();
  });

  it("leaves onboarding on the synced landing circle when the last owner step is skipped", () => {
    const { cleanup, state } = createState({ pathname: "/onboarding/tools" });

    state.syncLandingPath("/circles/general");
    flushSync();

    state.skip();

    expect(mocks.capture).toHaveBeenCalledWith("onboarding_completed", {
      flow: "owner",
      skipped_steps: 1,
      total_steps: 7,
    });
    expect(mocks.goto).toHaveBeenCalledExactlyOnceWith("/circles/general");
    cleanup();
  });

  it("completes a public email owner flow without counting domain as skipped", () => {
    const { cleanup, state } = createState({
      pathname: "/onboarding/tools",
      usesPublicEmailDomain: true,
    });

    state.continue();

    expect(mocks.capture).toHaveBeenCalledWith("onboarding_completed", {
      flow: "owner",
      skipped_steps: 0,
      total_steps: 6,
    });
    expect(mocks.capture).not.toHaveBeenCalledWith(
      "onboarding_step_skipped",
      expect.objectContaining({ step: "domain" }),
    );
    cleanup();
  });

  it("counts the steps skipped along the way when onboarding completes", () => {
    const { cleanup, state } = createState({ pathname: "/onboarding/team" });

    state.skip();
    landOn("/onboarding/plan");
    state.skip();
    landOn("/onboarding/tools");
    state.continue();

    expect(mocks.capture).toHaveBeenCalledWith("onboarding_completed", {
      flow: "owner",
      skipped_steps: 2,
      total_steps: 7,
    });
    cleanup();
  });

  it("reports the step someone steps back from", () => {
    const { cleanup, state } = createState({ pathname: "/onboarding/team" });

    state.back();

    expect(mocks.capture).toHaveBeenCalledExactlyOnceWith("onboarding_back_clicked", {
      step: "team",
      flow: "owner",
      step_index: 4,
    });
    expect(mocks.goto).toHaveBeenCalledExactlyOnceWith("/onboarding/slack");
    cleanup();
  });

  it("reports the step someone leaves onboarding from", () => {
    const { cleanup, state } = createState({ pathname: "/onboarding/team" });

    state.finishLater();

    expect(mocks.capture).toHaveBeenCalledExactlyOnceWith("onboarding_finish_later_clicked", {
      step: "team",
      flow: "owner",
      step_index: 4,
    });
    expect(mocks.goto).toHaveBeenCalledExactlyOnceWith("/");
    cleanup();
  });

  it("leaves onboarding early on the synced landing circle", () => {
    const { cleanup, state } = createState({ pathname: "/onboarding/team" });

    state.syncLandingPath("/circles/design");
    flushSync();

    state.finishLater();

    expect(mocks.goto).toHaveBeenCalledExactlyOnceWith("/circles/design");
    cleanup();
  });

  it("reports a step once however often the shell asks", () => {
    const { cleanup, state } = createState({ pathname: "/onboarding/you" });

    state.viewed();
    state.viewed();

    expect(mocks.capture).toHaveBeenCalledExactlyOnceWith("onboarding_step_viewed", {
      step: "you",
      flow: "owner",
      step_index: 0,
    });
    cleanup();
  });

  it("walks a joiner off an owner-only step onto their next step", () => {
    const { cleanup, state } = createState({
      pathname: "/onboarding/team",
      role: "member",
    });

    expect(state.flow).toBe("joiner");
    expect(Option.getOrNull(state.redirectTarget)).toBe("/onboarding/plan");
    cleanup();
  });

  it("keeps an owner on their own step", () => {
    const { cleanup, state } = createState({ pathname: "/onboarding/tools" });

    expect(Option.isNone(state.redirectTarget)).toBe(true);
    cleanup();
  });

  it("assumes the owner flow until a member role sync completes", () => {
    const { cleanup, state } = createState({ pathname: "/onboarding/team", sync: false });

    expect(state.roleKnown).toBe(false);
    expect(state.flow).toBe("owner");
    expect(Option.isNone(state.redirectTarget)).toBe(true);

    state.syncRole("member", false);
    flushSync();

    expect(state.roleKnown).toBe(false);
    expect(state.flow).toBe("owner");

    state.syncRole("admin", true);
    flushSync();

    expect(state.roleKnown).toBe(true);
    expect(state.flow).toBe("joiner");
    expect(Option.getOrNull(state.redirectTarget)).toBe("/onboarding/plan");
    cleanup();
  });

  it("holds the rail and the step actions while a member's role is still unknown", () => {
    const { cleanup, state } = createState({ pathname: "/onboarding/plan", sync: false });

    expect(state.awaitingRole).toBe(true);
    expect(state.canAdvance).toBe(false);

    state.continue();
    state.skip();
    state.finishLater();

    expect(mocks.capture).not.toHaveBeenCalled();
    expect(mocks.goto).not.toHaveBeenCalled();

    state.syncRole("member", true);
    flushSync();

    expect(state.awaitingRole).toBe(false);
    expect(state.canAdvance).toBe(true);
    cleanup();
  });

  it("lets the required steps act before any role can arrive", () => {
    const { cleanup, state } = createState({ pathname: "/onboarding/you", sync: false });

    expect(state.roleKnown).toBe(false);
    expect(state.awaitingRole).toBe(false);
    expect(state.canAdvance).toBe(true);
    cleanup();
  });

  it("keeps the step actions closed off a known step", () => {
    const { cleanup, state } = createState({ pathname: "/onboarding/join-offer" });

    expect(state.awaitingRole).toBe(false);
    expect(state.canAdvance).toBe(false);
    cleanup();
  });

  it("knows the flow without a role sync before a workspace exists", () => {
    const { cleanup, state } = createState({
      pathname: "/onboarding/workspace",
      memberId: "",
      sync: false,
    });

    expect(state.roleKnown).toBe(true);
    expect(state.flow).toBe("owner");
    cleanup();
  });

  it("finishes on a stored landing path and clears it", () => {
    sessionStorage.setItem(ONBOARDING_FINISH_PATH_STORAGE_KEY, "/circles/design");
    const { cleanup, state } = createState({ pathname: "/onboarding/you" });

    state.syncLandingPath("/circles/general");
    flushSync();

    expect(state.canFinishLater).toBe(true);
    expect(state.finishPath).toBe("/circles/design");

    state.finishLater();

    expect(mocks.goto).toHaveBeenCalledExactlyOnceWith("/circles/design");
    expect(sessionStorage.getItem(ONBOARDING_FINISH_PATH_STORAGE_KEY)).toBeNull();
    cleanup();
  });

  it("ignores a stored landing path that leaves the app", () => {
    sessionStorage.setItem(ONBOARDING_FINISH_PATH_STORAGE_KEY, "//evil.example.com");
    const { cleanup, state } = createState({ pathname: "/onboarding/you", memberId: "" });

    expect(state.canFinishLater).toBe(false);
    expect(state.finishPath).toBe("/");

    state.syncLandingPath("/circles/general");
    flushSync();

    expect(state.finishPath).toBe("/circles/general");
    cleanup();
  });

  it("holds redirects and the step actions until the Slack flag resolves", () => {
    vi.useFakeTimers();
    const { cleanup, state } = createState({
      pathname: "/onboarding/slack",
      slackFlag: false,
      slackFlagResolved: false,
    });

    expect(Option.isNone(state.redirectTarget)).toBe(true);

    vi.advanceTimersByTime(1500);
    flushSync();

    expect(Option.getOrNull(state.redirectTarget)).toBe("/onboarding/team");
    cleanup();
  });

  it("keeps the step before Slack closed until the Slack flag wait ends", () => {
    vi.useFakeTimers();
    const { cleanup, state } = createState({
      pathname: "/onboarding/domain",
      slackFlagResolved: false,
    });

    expect(state.canAdvance).toBe(false);
    state.continue();
    expect(mocks.goto).not.toHaveBeenCalled();

    vi.advanceTimersByTime(1500);
    flushSync();

    expect(state.canAdvance).toBe(true);
    state.continue();
    expect(mocks.goto).toHaveBeenCalledExactlyOnceWith("/onboarding/slack");
    cleanup();
  });

  it("moves from workspace to domain without waiting on the Slack flag", () => {
    vi.useFakeTimers();
    const { cleanup, state } = createState({
      pathname: "/onboarding/workspace",
      slackFlagResolved: false,
    });

    expect(state.canAdvance).toBe(true);
    state.continue();

    expect(mocks.goto).toHaveBeenCalledExactlyOnceWith("/onboarding/domain");
    cleanup();
  });

  it("holds a public email owner on workspace until the Slack flag wait ends", () => {
    vi.useFakeTimers();
    const { cleanup, state } = createState({
      pathname: "/onboarding/workspace",
      usesPublicEmailDomain: true,
      slackFlagResolved: false,
    });

    expect(state.canAdvance).toBe(false);
    cleanup();
  });

  it("drops the team step once the Slack import invited people", () => {
    const { cleanup, state } = createState({ pathname: "/onboarding/slack" });

    state.syncChatImport({ invitedCount: 3 });
    flushSync();

    expect(state.steps.map((step) => step.slug)).not.toContain("team");

    state.continue();

    expect(mocks.goto).toHaveBeenCalledExactlyOnceWith("/onboarding/plan");
    cleanup();
  });

  it("walks an owner off the team step once the Slack import invited people", () => {
    const { cleanup, state } = createState({ pathname: "/onboarding/team" });

    state.syncChatImport({ invitedCount: 1 });
    flushSync();

    expect(Option.getOrNull(state.redirectTarget)).toBe("/onboarding/plan");
    cleanup();
  });

  it("keeps the team step when the Slack step is off", () => {
    const { cleanup, state } = createState({ pathname: "/onboarding/team", slackFlag: false });

    state.syncChatImport({ invitedCount: 4 });
    flushSync();

    expect(Option.isNone(state.redirectTarget)).toBe(true);
    expect(Option.getOrNull(state.current)?.slug).toBe("team");
    cleanup();
  });

  it("finishes a Slack step opened from settings back on the workspace settings", () => {
    const { cleanup, state } = createState({ pathname: "/onboarding/slack?from=settings" });

    expect(state.fromSettings).toBe(true);
    expect(state.finishPath).toBe("/settings/workspace");

    state.viewed();
    state.continue();

    expect(mocks.capture).not.toHaveBeenCalled();
    expect(mocks.goto).toHaveBeenCalledExactlyOnceWith("/settings/workspace");
    cleanup();
  });

  it("finishes a settings-opened Slack step on the stored path and clears it", () => {
    sessionStorage.setItem(ONBOARDING_FINISH_PATH_STORAGE_KEY, "/settings/workspace?tab=slack");
    const { cleanup, state } = createState({ pathname: "/onboarding/slack?from=settings" });

    state.skip();

    expect(mocks.goto).toHaveBeenCalledExactlyOnceWith("/settings/workspace?tab=slack");
    expect(sessionStorage.getItem(ONBOARDING_FINISH_PATH_STORAGE_KEY)).toBeNull();
    cleanup();
  });

  it("points the import step at the picker when both imports are on", () => {
    const { cleanup, state } = createState({ pathname: "/onboarding/domain", discordFlag: true });

    state.continue();

    expect(mocks.goto).toHaveBeenCalledExactlyOnceWith("/onboarding/import");
    cleanup();
  });

  it("goes straight to the Discord wizard when only the Discord import is on", () => {
    const { cleanup, state } = createState({
      pathname: "/onboarding/domain",
      slackFlag: false,
      discordFlag: true,
    });

    state.continue();

    expect(mocks.goto).toHaveBeenCalledExactlyOnceWith("/onboarding/discord");
    cleanup();
  });

  it.each(["/onboarding/import", "/onboarding/slack", "/onboarding/discord"])(
    "places %s on the import step when both imports are on",
    (pathname) => {
      const { cleanup, state } = createState({ pathname, discordFlag: true });

      expect(Option.getOrNull(state.current)?.slug).toBe("import");
      expect(state.index).toBe(3);
      expect(Option.isNone(state.redirectTarget)).toBe(true);
      cleanup();
    },
  );

  it("reports the import step once across the picker and the wizard", () => {
    const { cleanup, state } = createState({ pathname: "/onboarding/import", discordFlag: true });

    state.viewed();
    landOn("/onboarding/slack");
    state.viewed();

    expect(mocks.capture).toHaveBeenCalledExactlyOnceWith("onboarding_step_viewed", {
      step: "import",
      flow: "owner",
      step_index: 3,
    });
    cleanup();
  });

  it("sends the picker straight to the only wizard and keeps where it was opened from", () => {
    const { cleanup, state } = createState({ pathname: "/onboarding/import?from=settings" });

    expect(Option.getOrNull(state.redirectTarget)).toBe("/onboarding/slack?from=settings");
    cleanup();
  });

  it("walks a Slack link onto the Discord wizard while only the Discord import is on", () => {
    const { cleanup, state } = createState({
      pathname: "/onboarding/slack",
      slackFlag: false,
      discordFlag: true,
    });

    expect(Option.isNone(state.current)).toBe(true);
    expect(Option.getOrNull(state.redirectTarget)).toBe("/onboarding/discord");
    cleanup();
  });

  it("walks the picker on to the team step while neither import is on", () => {
    const { cleanup, state } = createState({ pathname: "/onboarding/import", slackFlag: false });

    expect(Option.getOrNull(state.redirectTarget)).toBe("/onboarding/team");
    cleanup();
  });

  it("keeps the step before the import closed until the Discord flag wait ends", () => {
    vi.useFakeTimers();
    const { cleanup, state } = createState({
      pathname: "/onboarding/domain",
      discordFlagResolved: false,
    });

    expect(state.canAdvance).toBe(false);

    vi.advanceTimersByTime(1500);
    flushSync();

    expect(state.canAdvance).toBe(true);
    cleanup();
  });

  it("drops the team step once the Discord import invited people", () => {
    const { cleanup, state } = createState({
      pathname: "/onboarding/discord",
      slackFlag: false,
      discordFlag: true,
    });

    state.syncChatImport({ invitedCount: 2 });
    flushSync();

    state.continue();

    expect(mocks.goto).toHaveBeenCalledExactlyOnceWith("/onboarding/plan");
    cleanup();
  });

  it("exposes the imports that are on", () => {
    const { cleanup, state } = createState({ pathname: "/onboarding/import", discordFlag: true });

    expect(state.importProviders).toEqual(["slack", "discord"]);
    expect(state.includeSlack).toBe(true);
    expect(state.includeDiscord).toBe(true);
    cleanup();
  });
});
