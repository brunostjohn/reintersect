import type { ApiKeyTableSource } from "$lib/components/ui/settings/parts/developer/types";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import ApiKeysTable from "$lib/components/ui/settings/parts/developer/ApiKeysTable.svelte";

const makeApiKey = (id: string, overrides: Partial<ApiKeyTableSource> = {}): ApiKeyTableSource => ({
  access: "read",
  enabled: true,
  expiresAt: null,
  id,
  lastRequest: null,
  name: `Key ${id}`,
  prefix: "rei_",
  start: null,
  ...overrides,
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("ApiKeysTable", () => {
  it("renders loading, error/retry, and empty states", async () => {
    const loadingView = render(ApiKeysTable, {
      props: { apiKeys: [], loading: true },
    });

    expect(screen.getByLabelText("Loading API keys")).toBeDefined();
    loadingView.unmount();

    const onRetry = vi.fn();
    const errorView = render(ApiKeysTable, {
      props: { apiKeys: [], error: new Error("offline"), onRetry },
    });

    expect(screen.getByText("We couldn't load your API keys")).toBeDefined();
    await fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(onRetry).toHaveBeenCalledOnce();
    errorView.unmount();

    render(ApiKeysTable, { props: { apiKeys: [] } });
    expect(screen.getByText("No API keys yet")).toBeDefined();
  });

  it("renders only the public key preview", () => {
    const { container } = render(ApiKeysTable, {
      props: {
        apiKeys: [
          makeApiKey("safe", {
            prefix: "ignored_",
            start: "rei_live_",
          }),
        ],
      },
    });

    expect(container.textContent).toContain("rei_live_••••••••••••");
  });

  it("sorts by last used", async () => {
    render(ApiKeysTable, {
      props: {
        apiKeys: [
          makeApiKey("latest", {
            lastRequest: "2025-01-21T00:00:00.000Z",
            name: "Latest",
          }),
          makeApiKey("never", { name: "Never used" }),
          makeApiKey("earliest", {
            lastRequest: "2025-01-05T00:00:00.000Z",
            name: "Earliest",
          }),
        ],
      },
    });

    await fireEvent.click(screen.getAllByRole("button", { name: /Last used/i })[0]);

    const rows = screen.getAllByRole("row").slice(1);
    expect(within(rows[0]).getByText("Never used")).toBeDefined();
    expect(within(rows[1]).getByText("Earliest")).toBeDefined();
    expect(within(rows[2]).getByText("Latest")).toBeDefined();
  });

  it("filters by access and shows the no-match state", async () => {
    render(ApiKeysTable, {
      props: {
        apiKeys: [makeApiKey("read", { name: "Read key" })],
      },
    });

    expect(screen.getAllByRole("button", { name: "Filter API keys", hidden: true })).toHaveLength(
      1,
    );
    await fireEvent.click(screen.getByRole("button", { name: "Filter API keys" }));
    expect(screen.getAllByRole("button", { name: "Filter API keys", hidden: true })).toHaveLength(
      1,
    );
    await fireEvent.click(await screen.findByRole("menuitemcheckbox", { name: "Read and write" }));

    expect(screen.getByText("No matching API keys")).toBeDefined();
    expect(screen.queryByText("Read key")).toBeNull();

    await fireEvent.click(screen.getByRole("button", { name: "Clear filters" }));
    expect(screen.getByText("Read key")).toBeDefined();
  });

  it("filters by status", async () => {
    render(ApiKeysTable, {
      props: {
        apiKeys: [
          makeApiKey("active", { name: "Active key" }),
          makeApiKey("revoked", { enabled: false, name: "Revoked key" }),
        ],
      },
    });

    await fireEvent.click(screen.getByRole("button", { name: "Filter API keys" }));
    await fireEvent.click(await screen.findByRole("menuitemcheckbox", { name: "Revoked" }));

    expect(screen.getByText("Revoked key")).toBeDefined();
    expect(screen.queryByText("Active key")).toBeNull();
  });

  it("refreshes status when the next key expires", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2025-01-22T00:00:00.000Z"));

    try {
      render(ApiKeysTable, {
        props: {
          apiKeys: [
            makeApiKey("expiring", {
              expiresAt: Date.now() + 100,
              name: "Expiring key",
            }),
          ],
        },
      });

      expect(screen.getByText("Active")).toBeDefined();
      await vi.advanceTimersByTimeAsync(101);
      await vi.waitFor(() => expect(screen.getByText("Expired")).toBeDefined());
    } finally {
      vi.useRealTimers();
    }
  });

  it("paginates at ten rows", async () => {
    const apiKeys = Array.from({ length: 11 }, (_, index) =>
      makeApiKey(String(index + 1), { name: `Page key ${index + 1}` }),
    );

    render(ApiKeysTable, { props: { apiKeys } });

    expect(screen.getByText("Page 1 / 2")).toBeDefined();
    expect(screen.queryByText("Page key 11")).toBeNull();

    await fireEvent.click(screen.getByRole("button", { name: "Next page" }));

    expect(screen.getByText("Page 2 / 2")).toBeDefined();
    expect(screen.getByText("Page key 11")).toBeDefined();
    expect((screen.getByRole("button", { name: "Next page" }) as HTMLButtonElement).disabled).toBe(
      true,
    );
  });

  it("confirms and revokes an active key", async () => {
    const onRevoke = vi.fn().mockResolvedValue(undefined);
    render(ApiKeysTable, {
      props: {
        apiKeys: [makeApiKey("active", { name: "Deployments" })],
        onRevoke,
      },
    });

    await fireEvent.click(screen.getByRole("button", { name: "Revoke Deployments" }));
    expect(await screen.findByRole("alertdialog", { name: "Revoke API key?" })).toBeDefined();
    await fireEvent.click(screen.getByRole("button", { name: "Revoke key" }));

    await vi.waitFor(() => expect(onRevoke).toHaveBeenCalledWith("active"));
    await vi.waitFor(() =>
      expect(screen.queryByRole("alertdialog", { name: "Revoke API key?" })).toBeNull(),
    );
  });

  it("keeps the confirmation open when revocation fails", async () => {
    const onRevoke = vi.fn().mockRejectedValue(new Error("offline"));
    render(ApiKeysTable, {
      props: {
        apiKeys: [makeApiKey("active", { name: "Deployments" })],
        onRevoke,
      },
    });

    await fireEvent.click(screen.getByRole("button", { name: "Revoke Deployments" }));
    await fireEvent.click(await screen.findByRole("button", { name: "Revoke key" }));

    expect((await screen.findByRole("alert")).textContent).toContain(
      "The key could not be revoked. Please try again.",
    );
    expect(screen.getByRole("alertdialog", { name: "Revoke API key?" })).toBeDefined();
  });
  it("uses phone drawers for filtering and failed revoke confirmation", async () => {
    const mediaQuery = window.matchMedia("");
    vi.spyOn(window, "matchMedia").mockImplementation((query) => ({
      ...mediaQuery,
      media: query,
      matches: query.includes("max-width: 767px"),
    }));
    const onRevoke = vi.fn().mockRejectedValue(new Error("offline"));
    const view = render(ApiKeysTable, {
      props: { apiKeys: [makeApiKey("active", { name: "Deployments" })], onRevoke },
    });

    expect(screen.getAllByRole("button", { name: "Filter API keys", hidden: true })).toHaveLength(
      1,
    );
    await fireEvent.click(screen.getByRole("button", { name: "Filter API keys" }));
    expect(screen.getAllByRole("button", { name: "Filter API keys", hidden: true })).toHaveLength(
      1,
    );
    const filters = await screen.findByRole("dialog", { name: "Filter API keys" });
    await fireEvent.click(
      within(filters).getByRole("menuitemcheckbox", { name: "Read and write" }),
    );
    expect(
      within(filters)
        .getByRole("menuitemcheckbox", { name: "Read and write" })
        .getAttribute("aria-checked"),
    ).toBe("true");
    await fireEvent.click(within(filters).getByRole("button", { name: "Clear filters" }));
    expect(screen.getByText("Deployments")).toBeDefined();
    view.unmount();

    render(ApiKeysTable, {
      props: { apiKeys: [makeApiKey("active", { name: "Deployments" })], onRevoke },
    });
    await fireEvent.click(screen.getByRole("button", { name: "Revoke Deployments" }));
    const confirmation = await screen.findByRole("dialog", { name: "Revoke API key?" });
    await fireEvent.click(within(confirmation).getByRole("button", { name: "Revoke key" }));
    expect((await screen.findByRole("alert")).textContent).toContain(
      "The key could not be revoked.",
    );
    expect(onRevoke).toHaveBeenCalledWith("active");
    expect(screen.getByRole("dialog", { name: "Revoke API key?" })).toBeDefined();
  });
});
