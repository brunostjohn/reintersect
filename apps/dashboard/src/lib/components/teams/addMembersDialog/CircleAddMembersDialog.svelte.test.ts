import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/svelte";
import { tick } from "svelte";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  addMembersDialogState,
  openAddMembersDialog,
} from "$lib/components/teams/addMembersDialogState.svelte";
import CircleAddMembersDialog from "./CircleAddMembersDialog.svelte";

const mocks = vi.hoisted(() => ({
  getters: [] as Array<() => unknown>,
  options: [] as unknown[],
}));

vi.mock("@reintersect/zero", () => ({
  CIRCLE_MEMBERS_PAGE_SIZE: 50,
  getCircleMembersPageQuery: (args: unknown) => ({ kind: "circleMemberPage", args }),
  mutators: { teamMember: { batchAdd: vi.fn(), remove: vi.fn(), updateRole: vi.fn() } },
  queries: {
    circles: {
      findBySlug: (args: unknown) => ({ kind: "findBySlug", args }),
      memberRow: (args: unknown) => ({ kind: "circleMemberRow", args }),
    },
    orgs: { circleInviteSearch: (args: unknown) => ({ kind: "circleInviteSearch", args }) },
  },
}));

vi.mock("@reintersect/zero/helpers", () => ({ SEARCH_TERM_MAX_LENGTH: 100 }));

vi.mock("$lib/components/zero", () => ({
  useZero: () => ({ mutate: vi.fn() }),
  useZeroQuery: (getter: () => unknown, options: unknown) => {
    mocks.getters.push(getter);
    mocks.options.push(options);

    return { current: [], loading: false, stale: false };
  },
  ZeroVirtualList: () => undefined,
}));

beforeEach(() => {
  addMembersDialogState.open = false;
  addMembersDialogState.slug = null;
  mocks.getters.length = 0;
  mocks.options.length = 0;
  vi.stubGlobal(
    "ResizeObserver",
    class ResizeObserverStub {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  addMembersDialogState.open = false;
  addMembersDialogState.slug = null;
});

describe("CircleAddMembersDialog query lifecycle", () => {
  it("searches candidates only while a search is typed and releases them after the overlay closes", async () => {
    render(CircleAddMembersDialog);
    await tick();

    const [circleGetter, candidatesGetter] = mocks.getters;
    const [, candidatesOptions] = mocks.options;
    expect(circleGetter?.()).toBeUndefined();
    expect(candidatesGetter?.()).toBeUndefined();
    expect(candidatesOptions).toEqual({ ttl: "1m" });

    openAddMembersDialog("design-systems");
    await tick();

    expect(circleGetter?.()).toEqual({ kind: "findBySlug", args: { teamSlug: "design-systems" } });
    expect(candidatesGetter?.()).toBeUndefined();

    await fireEvent.input(screen.getByRole("textbox"), { target: { value: " ada " } });

    const searching = {
      kind: "circleInviteSearch",
      args: { circleSlug: "design-systems", search: "ada", limit: 50 },
    };
    await waitFor(() => expect(candidatesGetter?.()).toEqual(searching));

    addMembersDialogState.open = false;
    expect(candidatesGetter?.()).toEqual(searching);

    await tick();
    await waitFor(() => expect(candidatesGetter?.()).toBeUndefined());
    expect(circleGetter?.()).toBeUndefined();
  });
});
