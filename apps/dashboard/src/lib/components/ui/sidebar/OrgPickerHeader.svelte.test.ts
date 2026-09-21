import { cleanup, fireEvent, render } from "@testing-library/svelte";
import { tick } from "svelte";
import { afterEach, expect, test, vi } from "vitest";
import OrgPickerHeaderPlayground from "./OrgPickerHeaderPlayground.svelte";

const mocks = vi.hoisted(() => ({
  usePrefetch: vi.fn<(getOptions: () => { queries?: unknown; ttl?: string }) => void>(),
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
vi.mock("@reintersect/zero-svelte", () => ({ usePrefetch: mocks.usePrefetch }));
vi.mock("@reintersect/zero", () => ({
  queries: { searches: (args: unknown) => ({ kind: "searches", args }) },
}));
vi.mock("@sentry/sveltekit", () => ({ captureException: vi.fn() }));
vi.mock("svelte-sonner", () => ({ toast: { error: vi.fn() } }));

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

test("forwards the search intent to the rendered responsive links", async () => {
  const view = render(OrgPickerHeaderPlayground, {
    props: { state: "populated" },
  });
  await tick();

  const searchLinks = view.getAllByRole("link", { name: "Search" });
  expect(searchLinks).toHaveLength(1);
  const searchLink = searchLinks.at(0);
  if (!searchLink) throw new Error("Expected a search link");

  const activeOptions = () =>
    mocks.usePrefetch.mock.calls
      .map(([getOptions]) => getOptions())
      .filter(({ queries }) => queries);
  expect(activeOptions()).toEqual([]);
  await fireEvent.pointerEnter(searchLink);
  expect(activeOptions()).toEqual([
    { queries: { kind: "searches", args: { limit: 30 } }, ttl: "2m" },
  ]);

  await fireEvent.pointerLeave(searchLink);
  expect(activeOptions()).toEqual([]);
});
