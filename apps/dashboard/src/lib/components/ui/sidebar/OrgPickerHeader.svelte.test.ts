import { cleanup, fireEvent, render } from "@testing-library/svelte";
import { tick } from "svelte";
import { afterEach, expect, test, vi } from "vitest";
import OrgPickerHeaderPlayground from "./OrgPickerHeaderPlayground.svelte";

const mocks = vi.hoisted(() => ({
  openFrom: vi.fn(),
}));

vi.mock("$app/navigation", () => ({ goto: vi.fn() }));
vi.mock("$app/paths", () => ({ resolve: (path: string) => path }));
vi.mock("$app/state", () => ({ page: { url: new URL("http://localhost/"), state: {} } }));
vi.mock("$lib/authClient", () => ({
  auth: { organization: { setActive: vi.fn() } },
}));
vi.mock("$lib/components/zero", () => ({
  ZERO_CONTEXT_KEY: Symbol("zero"),
  useZeroQuery: () => ({ current: [] }),
}));
vi.mock("$lib/components/onboarding", () => ({ OrganisationForm: () => undefined }));
vi.mock("$lib/components/palette/paletteState.svelte", () => ({
  paletteState: { openFrom: mocks.openFrom },
}));
vi.mock("@reintersect/zero", () => ({ queries: {} }));
vi.mock("@sentry/sveltekit", () => ({ captureException: vi.fn() }));
vi.mock("svelte-sonner", () => ({ toast: { error: vi.fn() } }));

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  vi.restoreAllMocks();
});

test("opens the palette from the sidebar search button", async () => {
  const view = render(OrgPickerHeaderPlayground, {
    props: { state: "populated" },
  });
  await tick();

  expect(view.queryByRole("link", { name: "Search" })).toBeNull();

  const searchButtons = view.getAllByRole("button", { name: "Search" });
  expect(searchButtons).toHaveLength(1);
  const searchButton = searchButtons.at(0);
  if (!searchButton) throw new Error("Expected a search button");

  await fireEvent.click(searchButton);

  expect(mocks.openFrom).toHaveBeenCalledExactlyOnceWith({ entrypoint: "sidebar" });
});

test("offers no compose button beside search", async () => {
  const view = render(OrgPickerHeaderPlayground, {
    props: { state: "populated" },
  });
  await tick();

  expect(view.queryByRole("button", { name: "New Conversation" })).toBeNull();
  expect(view.getAllByRole("button").map((button) => button.getAttribute("aria-label"))).toEqual([
    "Switch workspace",
    "Search",
  ]);
});

test("keeps search in the mobile header instead of duplicating it in the sidebar", async () => {
  const mediaQuery = window.matchMedia("");
  vi.spyOn(window, "matchMedia").mockImplementation((query) => ({
    ...mediaQuery,
    media: query,
    matches: query.includes("max-width: 1023px"),
  }));

  const view = render(OrgPickerHeaderPlayground);
  await tick();

  expect(view.queryByRole("button", { name: "Search" })).toBeNull();
  expect(view.getByRole("button", { name: "Switch workspace" })).toBeTruthy();
});
