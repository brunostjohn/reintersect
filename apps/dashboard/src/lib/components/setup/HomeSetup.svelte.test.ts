import { cleanup, render, screen } from "@testing-library/svelte";
import { flushSync } from "svelte";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import HomeSetup from "./HomeSetup.svelte";

const mocks = vi.hoisted(() => ({ capture: vi.fn(), useSetupChecklist: vi.fn() }));

vi.mock("$lib/analytics", () => ({ analytics: { capture: mocks.capture } }));
vi.mock("./useSetupChecklist.svelte", () => ({ useSetupChecklist: mocks.useSetupChecklist }));

const ITEMS = [
  { id: "plan", label: "Connect your plan", hint: "", href: "/onboarding/plan", part: "act" },
  {
    id: "connectors",
    label: "Set up connectors",
    hint: "",
    href: "/onboarding/tools",
    part: "act",
  },
  { id: "first-post", label: "Create a conversation", hint: "", href: "/", part: "decide" },
  { id: "decision", label: "Create a decision", hint: "", href: "/", part: "decide" },
] as const;

const itemsWithOpen = (open: number) =>
  ITEMS.map((item, index) => ({ ...item, done: index >= open }));

interface ChecklistOptions {
  readonly ready: boolean;
  readonly dismissed: boolean;
  readonly open: number;
}

const fakeChecklist = (initial: ChecklistOptions) => {
  const state = $state({ ...initial });

  mocks.useSetupChecklist.mockReturnValue({
    get ready() {
      return state.ready;
    },
    get dismissed() {
      return state.dismissed;
    },
    get visible() {
      return state.ready && !state.dismissed && state.open > 0;
    },
    get items() {
      return itemsWithOpen(state.open);
    },
    get openItems() {
      return itemsWithOpen(state.open).filter(({ done }) => !done);
    },
    get doneCount() {
      return ITEMS.length - state.open;
    },
    get total() {
      return ITEMS.length;
    },
    get notes() {
      return [];
    },
    get workspaceName() {
      return "Reintersect";
    },
    dismiss: vi.fn(),
    select: vi.fn(),
    skip: vi.fn(),
  });

  return state;
};

const card = () => screen.queryByRole("region", { name: /Set up Reintersect/u });

const captured = (event: string) =>
  mocks.capture.mock.calls.filter(([name]) => name === event).length;

beforeEach(() => {
  vi.clearAllMocks();
});

afterEach(cleanup);

test("stays off the surface until the checklist data has loaded", () => {
  fakeChecklist({ ready: false, dismissed: false, open: 4 });
  render(HomeSetup);

  expect(card()).toBeNull();
  expect(captured("setup_checklist_shown")).toBe(0);
  expect(captured("setup_checklist_completed")).toBe(0);
});

test("stays off the surface when every step is already done", () => {
  fakeChecklist({ ready: true, dismissed: false, open: 0 });
  render(HomeSetup);

  expect(card()).toBeNull();
  expect(captured("setup_checklist_shown")).toBe(0);
  expect(captured("setup_checklist_completed")).toBe(0);
});

test("stays off the surface once the member has dismissed it", () => {
  fakeChecklist({ ready: true, dismissed: true, open: 3 });
  render(HomeSetup);

  expect(card()).toBeNull();
  expect(captured("setup_checklist_shown")).toBe(0);
});

test("renders open steps and captures one shown event", () => {
  fakeChecklist({ ready: true, dismissed: false, open: 3 });
  render(HomeSetup);

  expect(card()).not.toBeNull();
  expect(screen.getByText("1 of 4")).not.toBeNull();
  expect(mocks.capture).toHaveBeenCalledWith("setup_checklist_shown", {
    checklist_surface: "home",
    open_items: 3,
  });
  expect(captured("setup_checklist_shown")).toBe(1);
});

test("captures completion once the last open step closes and drops the card", () => {
  const state = fakeChecklist({ ready: true, dismissed: false, open: 1 });
  render(HomeSetup);

  expect(card()).not.toBeNull();

  state.open = 0;
  flushSync();

  expect(card()).toBeNull();
  expect(captured("setup_checklist_completed")).toBe(1);
});
