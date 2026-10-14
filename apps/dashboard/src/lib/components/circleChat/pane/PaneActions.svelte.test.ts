import type { ComponentProps } from "svelte";
import { cleanup, fireEvent, render, screen } from "@testing-library/svelte";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import PaneActions from "./PaneActions.test.svelte";

type Post = ComponentProps<typeof PaneActions>["post"];

const mocks = vi.hoisted(() => ({
  writable: true,
  decisions: {
    enabled: true,
    decided: false,
    loading: false,
    pending: false,
    latestRun: null as object | null,
    resolve: vi.fn(),
  },
  execute: {
    enabled: true,
    label: "Execute with agent",
    pending: false,
    blockedReason: undefined as string | undefined,
    request: vi.fn(),
  },
  call: {
    enabled: true,
    label: "Start a call",
    pending: false,
    live: false,
    joinTarget: undefined as object | undefined,
    request: vi.fn(),
  },
  resolveDialog: { open: false },
  resolveDialogMounts: 0,
  updateDialogShown: false,
  decisionBlockShown: false,
}));

vi.mock("$lib/hooks/isMac.svelte", () => ({ optionOrAlt: "⌥" }));
vi.mock("$lib/components/connect/circleWritable.svelte", () => ({
  useCircleWritable: () => ({
    get current() {
      return mocks.writable;
    },
  }),
}));
vi.mock("$lib/components/teams/postView/postDecisionState.svelte", () => ({
  providePostDecisionState: () => mocks.decisions,
  usePostDecisionState: () => mocks.decisions,
}));
vi.mock("$lib/components/teams/postView/executeIntent.svelte", () => ({
  useExecuteIntent: () => mocks.execute,
}));
vi.mock("$lib/components/calls/callIntent.svelte", () => ({
  useCallIntent: () => mocks.call,
}));
vi.mock("$lib/components/teams/postView/ResolveConversationDialog.svelte", () => ({
  default: (_anchor: unknown, props: { open: boolean }) => {
    mocks.resolveDialog = props;
    mocks.resolveDialogMounts += 1;
  },
}));
vi.mock("$lib/components/teams/UpdateDecisionDialog.svelte", () => ({
  default: () => {
    mocks.updateDialogShown = true;
  },
}));
vi.mock("$lib/components/teams/postView/ExecuteConversationDialog.svelte", () => ({
  default: () => undefined,
}));
vi.mock("$lib/components/teams/postView/DecisionBlock.svelte", () => ({
  default: () => {
    mocks.decisionBlockShown = true;
  },
}));

const POST = {
  id: "post",
  teamId: "circle",
  appStreamId: null,
  promotedAt: null,
  team: { emoji: "🛠️", name: "Backend" },
} as unknown as Post;

const renderActions = (post: Post = POST) => render(PaneActions, { post, teamSlug: "backend" });

beforeEach(() => {
  mocks.writable = true;
  Object.assign(mocks.decisions, {
    enabled: true,
    decided: false,
    loading: false,
    pending: false,
    latestRun: null,
  });
  mocks.execute.enabled = true;
  mocks.call.enabled = true;
  mocks.call.joinTarget = undefined;
  mocks.resolveDialog = { open: false };
  mocks.resolveDialogMounts = 0;
  mocks.updateDialogShown = false;
  mocks.decisionBlockShown = false;
});

afterEach(() => {
  cleanup();
});

describe("PaneActions", () => {
  it("shows labelled Resolve, Execute and Call buttons in a writable circle", () => {
    renderActions();

    expect(screen.getByRole("button", { name: "Resolve this conversation" }).textContent).toContain(
      "Resolve",
    );
    expect(screen.getByRole("button", { name: "Execute with agent" }).textContent).toContain(
      "Execute",
    );
    expect(screen.getByRole("button", { name: "Start a call" }).textContent).toContain("Call");
  });

  it("opens the resolve dialog for an undecided conversation", async () => {
    renderActions();

    await fireEvent.click(screen.getByRole("button", { name: "Resolve this conversation" }));

    expect(mocks.resolveDialog.open).toBe(true);
    expect(mocks.updateDialogShown).toBe(false);
  });

  it("mounts the resolve dialog and its editor only once Resolve is pressed", async () => {
    renderActions();

    expect(mocks.resolveDialogMounts).toBe(0);

    await fireEvent.click(screen.getByRole("button", { name: "Resolve this conversation" }));

    expect(mocks.resolveDialogMounts).toBe(1);
  });

  it("offers Update decision once decided and opens the update dialog", async () => {
    mocks.decisions.decided = true;
    renderActions();
    const button = screen.getByRole("button", { name: "Update decision" });

    expect(button.textContent).toContain("Update decision");

    await fireEvent.click(button);

    expect(mocks.updateDialogShown).toBe(true);
    expect(mocks.resolveDialog.open).toBe(false);
  });

  it("keeps Decide disabled while the decision loads", () => {
    mocks.decisions.loading = true;
    renderActions();

    expect(
      screen.getByRole<HTMLButtonElement>("button", { name: "Resolve this conversation" }).disabled,
    ).toBe(true);
  });

  it("hides every action in a read-only circle", () => {
    mocks.writable = false;
    mocks.decisions.enabled = false;
    mocks.execute.enabled = false;
    renderActions();

    expect(screen.queryAllByRole("button")).toHaveLength(0);
  });

  it("hides Decide and Execute on an unpromoted app conversation", () => {
    renderActions({ ...POST, appStreamId: "stream", promotedAt: null } as Post);

    expect(screen.queryByRole("button", { name: "Resolve this conversation" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Execute with agent" })).toBeNull();
    expect(screen.getByRole("button", { name: "Start a call" })).toBeTruthy();
  });

  it("shows the decision run card only while an undecided run is in flight", () => {
    renderActions();

    expect(mocks.decisionBlockShown).toBe(false);

    cleanup();
    mocks.decisions.latestRun = { id: "run", status: "gathering" };
    renderActions();

    expect(mocks.decisionBlockShown).toBe(true);
  });

  it("leaves the run card to the decision viewer once decided", () => {
    mocks.decisions.decided = true;
    mocks.decisions.latestRun = { id: "run", status: "gathering" };
    renderActions();

    expect(mocks.decisionBlockShown).toBe(false);
  });

  it("labels Call as Join while a call can be joined", () => {
    mocks.call.joinTarget = {};
    renderActions();

    expect(screen.getByRole("button", { name: "Start a call" }).textContent).toContain("Join");
  });

  it("collapses to icon buttons that keep their accessible names", () => {
    mocks.decisions.latestRun = { id: "run", status: "gathering" };
    render(PaneActions, { post: POST, teamSlug: "backend", compact: true });

    for (const name of ["Resolve this conversation", "Execute with agent", "Start a call"]) {
      expect(screen.getByRole("button", { name }).textContent?.trim()).toBe("");
    }
    expect(mocks.decisionBlockShown).toBe(false);
  });
});
