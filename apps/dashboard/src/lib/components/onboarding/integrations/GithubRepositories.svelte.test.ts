import { cleanup, render, screen } from "@testing-library/svelte";
import { afterEach, expect, it, vi } from "vitest";
import GithubRepositories from "./GithubRepositories.svelte";

const mocks = vi.hoisted(() => ({ goto: vi.fn() }));

vi.mock("$app/navigation", () => ({ goto: mocks.goto }));
vi.mock("$lib/analytics", () => ({ analytics: { capture: vi.fn() } }));
vi.mock("$lib/components/authGuard/context", () => ({
  useAuthContext: () => ({ orgId: "org-1" }),
}));
vi.mock("$lib/effect", () => ({ eq: { queryOptions: () => ({}) }, IntegrationsRPCClient: {} }));
vi.mock("@tanstack/svelte-query", () => ({
  createQuery: () => ({
    isSuccess: true,
    data: { repositories: [{ id: 1, fullName: "acme/widgets" }] },
  }),
}));

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

it("opens the repository prompt in a new tab without navigating onboarding", () => {
  render(GithubRepositories);

  const link = screen.getByRole("link", { name: /acme\/widgets/ });
  const target = new URL(link.getAttribute("href") ?? "", "https://app.reintersect.com");
  expect(target.pathname).toBe("/agents");
  expect(target.searchParams.get("prompt")).toContain("acme/widgets");
  expect(link.getAttribute("target")).toBe("_blank");
  expect(link.getAttribute("rel")).toContain("noopener");
  expect(mocks.goto).not.toHaveBeenCalled();
});
