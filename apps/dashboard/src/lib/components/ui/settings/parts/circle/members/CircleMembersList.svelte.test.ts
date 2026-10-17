import { cleanup, render } from "@testing-library/svelte";
import { flushSync } from "svelte";
import { afterEach, expect, test, vi } from "vitest";
import { presenceFixture } from "$lib/story/turnStateFixtures";
import CircleMembersList from "./CircleMembersList.svelte";

interface StatusesQuery {
  current: ReadonlyArray<unknown> | undefined;
  complete: boolean;
  incompleteWithData: boolean;
  error: unknown;
}

const world = vi.hoisted(() => ({
  statuses: undefined as unknown,
}));

vi.mock("$lib/components/zero", () => ({
  useZeroQuery: (query: () => { readonly query: { readonly queryName: string } } | undefined) =>
    query()?.query.queryName === "people.memberStatuses" ? world.statuses : { current: undefined },
}));

vi.mock("$lib/components/ui/settings/parts/list/SettingsVirtualCard.svelte", async () => ({
  default: (await import("./CircleMembersCardFixture.test.svelte")).default,
}));

vi.mock("./CircleMemberRow.svelte", async () => ({
  default: (await import("./CircleMemberRowProbe.test.svelte")).default,
}));

const PRIYA = {
  id: "member-priya",
  dndCallsRing: true,
  ...presenceFixture({ id: "member-priya", customStatusEmoji: "🌴", customStatusText: "Away" }),
};

const LIST = {
  slug: "design",
  memberId: "member-self",
  pinsSelf: false,
  myMembership: undefined,
  myRole: "admin",
  visibility: "private",
  filter: null,
  role: undefined,
  historyKey: "settings-circle-members-design-all",
  listContextParams: {},
  filterCountLength: 1,
  search: { active: false, term: "", clear: () => undefined },
  showEveryone: () => undefined,
  retry: () => undefined,
  getPageQuery: () => undefined,
  getSingleQuery: () => undefined,
  toStartRow: () => undefined,
  getRowKey: ({ memberId }: { readonly memberId: string }) => memberId,
};

const mountList = (statuses: StatusesQuery) => {
  const state = $state(statuses);

  world.statuses = state;

  const view = render(CircleMembersList, { props: { list: LIST as never } });

  flushSync();

  const surface = () => view.container.querySelector<HTMLElement>("[data-circle-members-statuses]");
  const row = () => view.container.querySelector<HTMLElement>(`[data-member-row="${PRIYA.id}"]`);
  const skeleton = () => view.container.querySelector("[data-member-skeleton-row]");
  const shown = () => {
    const rowElement = row();

    return rowElement !== null && rowElement.closest(".invisible") === null;
  };

  return { state, surface, row, skeleton, shown };
};

afterEach(() => {
  cleanup();
  world.statuses = undefined;
});

test("holds a cold circle's rows behind the skeleton until statuses land, then shows both at once", () => {
  const { state, surface, row, skeleton, shown } = mountList({
    current: [],
    complete: false,
    incompleteWithData: false,
    error: undefined,
  });

  expect(surface()?.dataset.circleMembersStatuses).toBe("pending");
  expect(skeleton()).not.toBeNull();
  expect(shown()).toBe(false);

  Object.assign(state, { current: [PRIYA], complete: true });
  flushSync();

  expect(surface()?.dataset.circleMembersStatuses).toBe("ready");
  expect(skeleton()).toBeNull();
  expect(shown()).toBe(true);
  expect(row()?.dataset.status).toBe("🌴");
});

test("waits for nothing when the workspace's statuses are already loaded", () => {
  const { surface, row, skeleton, shown } = mountList({
    current: [PRIYA],
    complete: false,
    incompleteWithData: true,
    error: undefined,
  });

  expect(surface()?.dataset.circleMembersStatuses).toBe("ready");
  expect(skeleton()).toBeNull();
  expect(shown()).toBe(true);
  expect(row()?.dataset.status).toBe("🌴");
});

test("does not hold the rows forever when statuses fail to load", () => {
  const { shown } = mountList({
    current: [],
    complete: false,
    incompleteWithData: false,
    error: { message: "The sync connection dropped" },
  });

  expect(shown()).toBe(true);
});
