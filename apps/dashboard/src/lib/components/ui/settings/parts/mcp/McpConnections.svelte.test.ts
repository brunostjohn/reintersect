import type { McpConnectionRow } from "$lib/components/ui/settings/parts/mcp/types";
import { cleanup, fireEvent, render, screen } from "@testing-library/svelte";
import { toast } from "svelte-sonner";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import McpConnections from "$lib/components/ui/settings/parts/mcp/McpConnections.svelte";

vi.mock("$lib/effect", () => ({
  eq: {
    mutationOptions: (options: unknown) => options,
    queryOptions: (options: unknown) => options,
  },
  McpRPCClient: {},
}));

vi.mock("svelte-sonner", () => ({
  toast: { success: vi.fn(), error: vi.fn() },
}));

interface DisconnectCallbacks {
  readonly onSuccess: (result: unknown, target: McpConnectionRow) => void;
  readonly onError: (error: unknown, target: McpConnectionRow) => void;
}

const disconnect: { current: DisconnectCallbacks | null } = { current: null };

vi.mock("@tanstack/svelte-query", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@tanstack/svelte-query")>();

  return {
    ...actual,
    createMutation: (factory: () => DisconnectCallbacks) => {
      disconnect.current = factory();

      return { isPending: false, mutate: vi.fn() };
    },
  };
});

const row = (overrides: Partial<McpConnectionRow> = {}): McpConnectionRow => ({
  clientId: "client_claude",
  name: "Claude Code",
  client: "claude-code",
  logo: null,
  version: "2.1.4",
  connectedAt: new Date(Date.now() - 4 * 60 * 60 * 1000),
  lastUsedAt: new Date(Date.now() - 2 * 60 * 60 * 1000),
  needsReconnect: false,
  ...overrides,
});

const props = (overrides: Record<string, unknown> = {}) => ({
  rows: [],
  loading: false,
  failed: false,
  onRetry: vi.fn(),
  onDisconnected: vi.fn(),
  ...overrides,
});

beforeEach(() => {
  vi.mocked(toast.success).mockClear();
  vi.mocked(toast.error).mockClear();
});

afterEach(cleanup);

describe("McpConnections", () => {
  it("invites the user to finish the steps when nothing is connected", () => {
    render(McpConnections, props());

    expect(screen.getByText("No clients connected yet")).toBeDefined();
  });

  it("shows placeholder rows while the first load is in flight", () => {
    render(McpConnections, props({ loading: true }));

    expect(screen.getAllByTestId("mcp-skeleton-row")).toHaveLength(3);
    expect(screen.queryByText("No clients connected yet")).toBeNull();
  });

  it("offers a retry when the list could not be loaded", async () => {
    const onRetry = vi.fn();

    render(McpConnections, props({ failed: true, onRetry }));

    expect(screen.getByTestId("mcp-connections-error")).toBeDefined();

    await fireEvent.click(screen.getByRole("button", { name: "Try again" }));

    expect(onRetry).toHaveBeenCalledOnce();
  });

  it("keeps showing cached rows when a refresh fails", () => {
    render(McpConnections, props({ failed: true, rows: [row()] }));

    expect(screen.getByText("Claude Code", { selector: "span" })).toBeDefined();
    expect(screen.queryByTestId("mcp-connections-error")).toBeNull();
  });

  it("lists each connected client with its reported version", () => {
    render(
      McpConnections,
      props({
        rows: [row(), row({ clientId: "client_cursor", name: "Cursor", version: "1.7.0" })],
      }),
    );

    expect(screen.getByText("Claude Code", { selector: "span" })).toBeDefined();
    expect(screen.getByText("2.1.4")).toBeDefined();
    expect(screen.getByText("Cursor", { selector: "span" })).toBeDefined();
    expect(screen.getByText("1.7.0")).toBeDefined();
  });

  it("names the client the disconnect was started for, not whichever is selected now", () => {
    const claude = row();
    const cursor = row({ clientId: "client_cursor", name: "Cursor" });

    const onDisconnected = vi.fn();

    render(McpConnections, props({ rows: [claude, cursor], onDisconnected }));

    disconnect.current?.onSuccess(undefined, claude);
    expect(onDisconnected).toHaveBeenCalledTimes(1);
    expect(vi.mocked(toast.success)).not.toHaveBeenCalled();

    disconnect.current?.onError(new Error("nope"), cursor);
    expect(vi.mocked(toast.error)).toHaveBeenCalledWith("Failed to disconnect Cursor");
  });

  it("flags a client whose token has lapsed with the badge alone", () => {
    render(McpConnections, props({ rows: [row({ needsReconnect: true })] }));

    expect(screen.getByText("Needs reconnection")).toBeDefined();
  });
});
