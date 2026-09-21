import { cleanup, render, waitFor } from "@testing-library/svelte";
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
  mutators: { teamMember: { batchAdd: vi.fn() } },
  queries: {
    circles: {
      thisCircle: (args: unknown) => ({ kind: "thisCircle", args }),
      members: (args: unknown) => ({ kind: "circleMembers", args }),
    },
    orgs: { orgMembers: (args: unknown) => ({ kind: "orgMembers", args }) },
  },
}));

vi.mock("$lib/components/zero", () => ({
  useZero: () => ({ mutate: vi.fn() }),
  useZeroQuery: (getter: () => unknown, options: unknown) => {
    mocks.getters.push(getter);
    mocks.options.push(options);

    return { current: [], loading: false, stale: false };
  },
}));

beforeEach(() => {
  addMembersDialogState.open = false;
  addMembersDialogState.slug = null;
  mocks.getters.length = 0;
  mocks.options.length = 0;
});

afterEach(() => {
  cleanup();
  addMembersDialogState.open = false;
  addMembersDialogState.slug = null;
});

describe("CircleAddMembersDialog query lifecycle", () => {
  it("keeps scoped reads alive through close and releases them after the overlay closes", async () => {
    render(CircleAddMembersDialog);
    await tick();

    const [, orgMembersGetter] = mocks.getters;
    const [, orgMembersOptions] = mocks.options;
    expect(orgMembersGetter?.()).toBeUndefined();
    expect(orgMembersOptions).toEqual({ ttl: "1m" });

    openAddMembersDialog("design-systems");
    await tick();

    expect(orgMembersGetter?.()).toEqual({ kind: "orgMembers", args: { search: undefined } });

    addMembersDialogState.open = false;
    expect(orgMembersGetter?.()).toEqual({ kind: "orgMembers", args: { search: undefined } });

    await tick();
    await waitFor(() => expect(orgMembersGetter?.()).toBeUndefined());

    openAddMembersDialog("design-systems");
    await tick();
    expect(orgMembersGetter?.()).toEqual({ kind: "orgMembers", args: { search: undefined } });
  });
});
