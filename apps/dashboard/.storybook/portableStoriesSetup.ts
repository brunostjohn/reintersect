import { cleanup } from "@testing-library/svelte";
import { afterEach, beforeEach, expect, vi } from "vitest";

vi.mock("$app/navigation", () => ({
  afterNavigate: vi.fn(),
  beforeNavigate: vi.fn(),
  goto: vi.fn(),
  invalidateAll: vi.fn(),
  preloadCode: vi.fn(),
  preloadData: vi.fn(),
}));
vi.mock("$app/paths", () => ({ base: "", resolve: (path: string) => path }));
vi.mock("$app/state", () => ({
  navigating: { to: null },
  page: { url: new URL("http://localhost/"), state: {} },
}));
vi.mock("$lib/components/Head.svelte", () => ({ default: () => undefined }));
vi.mock("$lib/components/UpdatePlease.svelte", () => ({ default: () => undefined }));
vi.mock("$lib/posthog", () => ({
  posthog: {
    _isIdentified: () => false,
    getFeatureFlagResult: () => undefined,
    onFeatureFlags: () => () => undefined,
    capture: () => undefined,
  },
}));

const networkRequest = vi.fn((url: string) =>
  Promise.reject(new Error(`Unexpected story network request to ${url}`)),
);

const storyFetch = (input: RequestInfo | URL) => {
  const url = input instanceof Request ? input.url : String(input);

  return /\/file-preview\/fixtures\/|\/asset\/(file|image)\//.test(url)
    ? Promise.reject(new Error("Story file preview request"))
    : networkRequest(url);
};

vi.stubGlobal("fetch", storyFetch);
Element.prototype.scrollTo = () => undefined;
Element.prototype.animate = () => ({ cancel: () => undefined }) as never;
vi.stubGlobal(
  "ResizeObserver",
  class {
    observe() {}
    unobserve() {}
    disconnect() {}
  },
);
vi.stubGlobal(
  "IntersectionObserver",
  class {
    observe() {}
    unobserve() {}
    disconnect() {}
    takeRecords() {
      return [];
    }
  },
);

beforeEach(() => {
  networkRequest.mockClear();
  vi.stubGlobal("fetch", storyFetch);
});

afterEach(() => {
  cleanup();
  expect(networkRequest).not.toHaveBeenCalled();
});
