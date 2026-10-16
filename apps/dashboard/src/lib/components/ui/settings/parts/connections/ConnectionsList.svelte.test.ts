import type { Connection } from "@reintersect/backend/schema";
import { m } from "@reintersect/copy/messages";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  STORY_CONNECTION,
  STORY_CONNECTION_EXPIRED,
  STORY_CONNECTOR_NEW,
  STORY_CONNECTOR_OFF,
} from "$lib/components/ui/settings/parts/organisation/integrations/integrationStoryFixtures";
import ConnectionsListHarness from "./ConnectionsList.test.svelte";

const mocks = vi.hoisted(() => ({
  url: { current: new URL("http://localhost/settings/agents/connectors") },
  appConnections: { current: [] as ReadonlyArray<unknown> },
  mutationFn: vi.fn(),
  replaceState: vi.fn(),
  toastSuccess: vi.fn(),
  toastError: vi.fn(),
}));

vi.mock("$app/navigation", () => ({
  afterNavigate: vi.fn(),
  beforeNavigate: vi.fn(),
  goto: vi.fn(),
  invalidateAll: vi.fn(),
  preloadCode: vi.fn(),
  replaceState: mocks.replaceState,
}));

vi.mock("$app/paths", () => ({ base: "", resolve: (path: string) => path }));

vi.mock("$app/state", () => ({
  page: {
    get url() {
      return mocks.url.current;
    },
    state: {},
  },
}));

vi.mock("$lib/posthog", () => ({
  posthog: {
    _isIdentified: () => false,
    getFeatureFlagResult: () => undefined,
    onFeatureFlags: () => () => undefined,
    capture: () => undefined,
  },
}));

vi.mock("$lib/effect", async (importOriginal) => ({
  ...(await importOriginal<typeof import("$lib/effect")>()),
  eq: {
    queryOptions: (options: object) => ({
      ...options,
      queryFn: () => Promise.resolve(mocks.appConnections.current),
    }),
    mutationOptions: (options: object) => ({ ...options, mutationFn: mocks.mutationFn }),
  },
}));

vi.mock("svelte-sonner", async (importOriginal) => ({
  ...(await importOriginal<typeof import("svelte-sonner")>()),
  toast: { success: mocks.toastSuccess, error: mocks.toastError },
}));

const SLACK: Connection = {
  id: "acc_slack",
  toolkitSlug: "slack",
  toolkitName: "Slack",
  status: "ACTIVE",
  statusReason: null,
  isDisabled: false,
  createdAt: "2026-08-12T09:00:00.000Z",
};

const SENTRY = {
  ...STORY_CONNECTION,
  id: "connection-sentry",
  connectorId: STORY_CONNECTOR_NEW.id,
  connector: STORY_CONNECTOR_NEW,
};

const NOTION_OFF = {
  ...STORY_CONNECTION_EXPIRED,
  id: "connection-notion",
  connectorId: STORY_CONNECTOR_OFF.id,
  connector: STORY_CONNECTOR_OFF,
};

const rowFor = async (name: string) => {
  const title = await screen.findByText(name);
  const row = title.closest<HTMLElement>("[data-testid='mcp-connection-row']");

  expect(row).not.toBeNull();

  return within(row ?? document.body);
};

const confirmDisconnect = async (name: string) => {
  const row = await rowFor(name);

  await fireEvent.click(
    row.getByRole("button", {
      name: m.settings_agents_connectors_actions_label({ toolkit: name }),
    }),
  );
  await fireEvent.click(
    await screen.findByRole("menuitem", { name: m.common_actions_disconnect() }),
  );

  const dialog = await screen.findByRole("alertdialog");

  expect(within(dialog).getByText(m.mcp_connectors_disconnect_title({ name }))).toBeDefined();

  await fireEvent.click(
    within(dialog).getByRole("button", { name: m.common_actions_disconnect() }),
  );
};

afterEach(() => {
  cleanup();
  mocks.url.current = new URL("http://localhost/settings/agents/connectors");
  mocks.appConnections.current = [];
});

describe("ConnectionsList MCP connections", () => {
  it("lists the member's MCP connections in the same list as their apps", async () => {
    mocks.appConnections.current = [SLACK];

    render(ConnectionsListHarness, {
      props: { mcpConnections: [STORY_CONNECTION, SENTRY] },
    });

    await screen.findByText("Slack");

    const names = screen
      .getAllByText(/^(Slack|Linear|Sentry)$/)
      .map((element) => element.textContent);

    expect(names).toStrictEqual(["Linear", "Sentry", "Slack"]);
  });

  it("offers reconnect on an expired connection only while its server takes sign-ins", async () => {
    render(ConnectionsListHarness, {
      props: { mcpConnections: [STORY_CONNECTION_EXPIRED, NOTION_OFF] },
    });

    const linear = await rowFor("Linear");
    const reconnect = linear.getByRole("link", {
      name: m.settings_agents_connectors_reconnect_label({ toolkit: "Linear" }),
    });

    expect(reconnect.getAttribute("href")).toContain("connectorId=connector-linear");

    const notion = await rowFor("Notion");

    expect(notion.getByText(m.common_status_expired())).toBeDefined();
    expect(notion.queryByRole("link")).toBeNull();
  });

  it("disconnects the confirmed server and drops its row", async () => {
    mocks.mutationFn.mockResolvedValue(undefined);

    render(ConnectionsListHarness, {
      props: { mcpConnections: [STORY_CONNECTION, SENTRY] },
    });

    await confirmDisconnect("Linear");

    await waitFor(() => expect(screen.queryByText("Linear")).toBeNull());
    expect(mocks.mutationFn).toHaveBeenCalledOnce();
    expect(mocks.mutationFn.mock.calls[0]?.[0]).toMatchObject({
      mcpConnectorId: "connector-linear",
    });
    expect(screen.getByText("Sentry")).toBeDefined();
    expect(mocks.toastError).not.toHaveBeenCalled();
  });

  it("brings the row back and says so when the disconnect fails", async () => {
    mocks.mutationFn.mockRejectedValue(new Error("offline"));

    render(ConnectionsListHarness, {
      props: { mcpConnections: [STORY_CONNECTION, SENTRY] },
    });

    await confirmDisconnect("Linear");

    await waitFor(() =>
      expect(mocks.toastError).toHaveBeenCalledWith(
        m.mcp_connectors_disconnect_failed({ name: "Linear" }),
      ),
    );
    expect(await screen.findByText("Linear")).toBeDefined();
  });

  it("shows the load failure when MCP connections fail and nothing else is connected", async () => {
    render(ConnectionsListHarness, { props: { mcpConnections: "error" } });

    expect(await screen.findByTestId("connections-error")).toBeDefined();
  });

  it("clears the sign-in return params once without a toast when the reconnect succeeded", async () => {
    mocks.url.current = new URL(
      "http://localhost/settings/agents/connectors?connector=connector-linear&mcpConnect=connected",
    );

    render(ConnectionsListHarness, {
      props: { mcpConnections: [STORY_CONNECTION, SENTRY] },
    });

    await waitFor(() => expect(mocks.replaceState).toHaveBeenCalledOnce());
    expect(mocks.toastSuccess).not.toHaveBeenCalled();
    expect(String(mocks.replaceState.mock.calls[0]?.[0])).toBe(
      "http://localhost/settings/agents/connectors",
    );
  });

  it("reports a failed reconnect when the server's sign-in did not finish", async () => {
    mocks.url.current = new URL(
      "http://localhost/settings/agents/connectors?connector=connector-linear&mcpConnect=failed&reason=access-denied",
    );

    render(ConnectionsListHarness, {
      props: { mcpConnections: [STORY_CONNECTION_EXPIRED] },
    });

    await waitFor(() =>
      expect(mocks.toastError).toHaveBeenCalledWith(
        m.settings_agents_connectors_reconnect_failed({ toolkit: "Linear" }),
      ),
    );
    expect(mocks.toastSuccess).not.toHaveBeenCalled();
  });
});
