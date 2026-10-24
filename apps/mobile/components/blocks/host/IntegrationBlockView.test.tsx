/// <reference types="jest" />

import type { ReactNode } from "react";
import type { BlockRowHost, HostedBlock, HostedMirror } from "./types";
import { act, fireEvent, render, screen } from "@testing-library/react-native";
import { StyleSheet } from "react-native";
import { IntegrationBlockView } from "./IntegrationBlockView";
import { BlockRowHostContext } from "./rowHost";
import { RowLiveness, RowLivenessContext } from "./rowLiveness";

interface MockData {
  row: Record<string, unknown> | undefined;
  failed: boolean;
}

const mockData: { current: MockData } = { current: { row: undefined, failed: false } };
const mockActions = {
  dispatch: jest.fn(),
  setViewerValue: jest.fn(),
  reopen: jest.fn(),
  searchOptions: jest.fn(),
  refresh: jest.fn(),
};
const mockCrash: { current: boolean } = { current: false };
const mockHosted: { current: unknown } = { current: undefined };
const mockTreeMounts: { current: number } = { current: 0 };

jest.mock("./useIntegrationBlockData", () => ({
  useIntegrationBlockData: (_blockId: string, hosted: unknown) => {
    mockHosted.current = hosted;

    return {
      ...mockData.current,
      viewer: { memberId: "member_viewer", name: "Viewer", imageUrl: undefined },
      viewerValues: [],
      tallies: [],
    };
  },
}));
jest.mock("./useIntegrationBlockActions", () => ({
  useIntegrationBlockActions: () => mockActions,
}));
jest.mock("@/components/blocks/core/useInstalledApps", () => ({
  useInstalledApps: () => ({
    attributionOf: (appId: string) => (appId === "app_1" ? { name: "Acme Deploys" } : undefined),
  }),
}));
jest.mock("@/components/blocks/core/useBlockOpenLink", () => ({
  useBlockOpenLink: () => jest.fn(),
}));
jest.mock("@/components/blocks/core/BlockUiTree", () => {
  const { Text } = require("react-native");
  const { useBlockFrame, useBlockSession } = require("@/components/blocks/core/context");
  const { useBlockLive } = require("@/components/blocks/core/live");
  const { useBlockWidth } = require("@/components/blocks/core/width");
  const { useEffect } = jest.requireActual<typeof import("react")>("react");

  const BlockUiTree = ({
    tree,
    fallback,
  }: {
    tree: { title: string; invalid?: boolean };
    fallback?: ReactNode;
  }) => {
    const frame = useBlockFrame();
    const session = useBlockSession();
    const live = useBlockLive();
    const width = useBlockWidth();

    useEffect(() => {
      mockTreeMounts.current += 1;
    }, []);

    if (mockCrash.current) throw new Error("render failed");
    if (tree.invalid) return fallback;

    return (
      <>
        <Text testID="tree">
          {[
            tree.title,
            session.mode.kind,
            frame.attribution?.name ?? "unknown app",
            frame.fromDevInstall ? "dev" : "installed",
          ].join("|")}
        </Text>
        <Text testID="scope">{[live ? "live" : "dormant", width].join("|")}</Text>
      </>
    );
  };

  return { BlockUiTree };
});
jest.mock("@reintersect/tiptap/react-native", () => {
  const { Text, View } = require("react-native");

  return {
    IntegrationBlockFallback: ({
      title,
      summary,
      notice,
      footer,
    }: {
      title: string;
      summary: string;
      notice?: string;
      footer?: ReactNode;
    }) => (
      <View>
        <Text testID="fallback">{[title, summary, notice ?? "no notice"].join("|")}</Text>
        {footer}
      </View>
    ),
  };
});
jest.mock("@/components/blocks/frame/BlockAttribution", () => {
  const { Text } = require("react-native");

  return {
    BlockAttribution: ({
      attribution,
      fromDevInstall,
    }: {
      attribution?: { name: string };
      fromDevInstall?: boolean;
    }) => (
      <Text testID="attribution">
        {[attribution?.name ?? "unknown app", fromDevInstall ? "dev" : "installed"].join("|")}
      </Text>
    ),
  };
});
jest.mock("@reintersect/ui-react-native", () => ({ Text: require("react-native").Text }));
jest.mock("@/components/native/Icon", () => ({ Icon: () => null }));
jest.mock("@sentry/react-native", () => {
  const { Component } = jest.requireActual<typeof import("react")>("react");

  // biome-ignore lint/style/useReactFunctionComponents: React error boundaries are class components
  class ErrorBoundary extends Component<
    { fallback: () => ReactNode; children: ReactNode },
    { failed: boolean }
  > {
    state = { failed: false };

    static getDerivedStateFromError() {
      return { failed: true };
    }

    render() {
      return this.state.failed ? this.props.fallback() : this.props.children;
    }
  }

  return { ErrorBoundary };
});

const ATTRS = {
  blockId: "block_1",
  appId: "app_1",
  blockType: "poll",
  title: "Where should the offsite be?",
  summary: "Poll: 7 votes",
};

const row = (overrides: Record<string, unknown> = {}) => ({
  id: "block_1",
  revision: 1,
  final: false,
  tree: { title: "Live tree" },
  summary: "Poll: 8 votes",
  reopenable: true,
  canReopen: true,
  audienceSlots: [],
  staleAfter: null,
  ...overrides,
});

const show = (interactive = true) =>
  render(<IntegrationBlockView attrs={ATTRS} interactive={interactive} />);

const hostedIn = (liveness: RowLiveness, host: BlockRowHost) =>
  render(
    <RowLivenessContext value={liveness}>
      <BlockRowHostContext value={host}>
        <IntegrationBlockView attrs={ATTRS} interactive />
      </BlockRowHostContext>
    </RowLivenessContext>,
  );

beforeEach(() => {
  jest.clearAllMocks();
  mockData.current = { row: undefined, failed: false };
  mockCrash.current = false;
  mockHosted.current = undefined;
  mockTreeMounts.current = 0;
});

describe("IntegrationBlockView", () => {
  it("shows the title and summary while the row is loading or missing", () => {
    show();

    expect(screen.getByTestId("fallback")).toHaveTextContent(
      "Where should the offsite be?|Poll: 7 votes|no notice",
    );
    expect(screen.getByTestId("attribution")).toHaveTextContent("Acme Deploys|installed");
  });

  it("adds the load notice when Zero reports an error", () => {
    mockData.current = { row: undefined, failed: true };
    show();

    expect(screen.getByTestId("fallback")).toHaveTextContent(
      "Where should the offsite be?|Poll: 7 votes|This block didn't load. Here's its summary.",
    );
  });

  it("leaves the attribution and its footer off an invalid agent block's fallback", () => {
    mockData.current = {
      row: row({
        tree: { title: "Broken", invalid: true },
        attribution: { name: "Reintersect", system: true },
      }),
      failed: false,
    };
    show();

    expect(screen.getByTestId("fallback")).toHaveTextContent(
      "Where should the offsite be?|Poll: 8 votes|This block didn't load. Here's its summary.",
    );
    expect(screen.queryByTestId("attribution")).toBeNull();
  });

  it("keeps an agent block's inactive notice in its fallback without the attribution", () => {
    mockData.current = {
      row: row({
        tree: { title: "Broken", invalid: true },
        attribution: { name: "Reintersect", system: true },
        inactive: "retired",
      }),
      failed: false,
    };
    show();

    expect(screen.getByTestId("integrationBlockInactive")).toBeTruthy();
    expect(screen.queryByTestId("attribution")).toBeNull();
  });

  it("still attributes an invalid third-party block's fallback", () => {
    mockData.current = {
      row: row({ tree: { title: "Broken", invalid: true }, attribution: { name: "Mirror App" } }),
      failed: false,
    };
    show();

    expect(screen.getByTestId("attribution")).toHaveTextContent("Mirror App|installed");
  });

  it("renders the live tree with the installed app's attribution", () => {
    mockData.current = { row: row(), failed: false };
    show();

    expect(screen.getByTestId("tree")).toHaveTextContent(
      "Live tree|interactive|Acme Deploys|installed",
    );
    expect(screen.queryByTestId("integrationBlockLock")).toBeNull();
  });

  it("marks another member's test install and prefers the row's own attribution", () => {
    mockData.current = {
      row: row({ developerMemberId: "member_dev", attribution: { name: "Mirror App" } }),
      failed: false,
    };
    show();

    expect(screen.getByTestId("tree")).toHaveTextContent("Live tree|interactive|Mirror App|dev");
  });

  it("keeps the viewer's own test install unmarked", () => {
    mockData.current = { row: row({ developerMemberId: "member_viewer" }), failed: false };
    show();

    expect(screen.getByTestId("tree")).toHaveTextContent(
      "Live tree|interactive|Acme Deploys|installed",
    );
  });

  it("reads mirrors statically without a lock line", () => {
    mockData.current = { row: row({ readOnly: true, final: true }), failed: false };
    show();

    expect(screen.getByTestId("tree")).toHaveTextContent("Live tree|static|Acme Deploys|installed");
    expect(screen.queryByTestId("integrationBlockLock")).toBeNull();
  });

  it("offers Reopen under a final block only to people who may reopen it", () => {
    mockData.current = { row: row({ final: true }), failed: false };
    show();

    expect(screen.getByTestId("integrationBlockLock")).toHaveTextContent("Closed·Reopen");
    fireEvent.press(screen.getByTestId("integrationBlockReopen"));
    expect(mockActions.reopen).toHaveBeenCalledWith("block_1");
  });

  it("shows the lock without Reopen when the block cannot be reopened", () => {
    mockData.current = { row: row({ final: true, canReopen: false }), failed: false };
    show();

    expect(screen.getByTestId("integrationBlockLock")).toHaveTextContent("Closed");
    expect(screen.queryByTestId("integrationBlockReopen")).toBeNull();
  });

  it("falls back with the notice when the tree crashes", () => {
    mockData.current = { row: row(), failed: false };
    mockCrash.current = true;
    jest.spyOn(console, "error").mockImplementation(() => undefined);
    show();

    expect(screen.getByTestId("fallback")).toHaveTextContent(
      "Where should the offsite be?|Poll: 7 votes|This block didn't load. Here's its summary.",
    );
    expect(screen.getByTestId("attribution")).toHaveTextContent("unknown app|installed");
  });

  it("renders feed previews static and dormant", () => {
    mockData.current = { row: row(), failed: false };
    show(false);

    expect(screen.getByTestId("tree")).toHaveTextContent("Live tree|static|Acme Deploys|installed");
    expect(screen.getByTestId("scope")).toHaveTextContent(/^dormant\|/u);
  });

  it("stays dormant until its row is visible, then upgrades in place and stays live", () => {
    mockData.current = { row: row(), failed: false };
    const liveness = new RowLiveness();
    hostedIn(liveness, { rowKey: "message_1", width: 314 });

    expect(screen.getByTestId("scope")).toHaveTextContent("dormant|314");

    act(() => liveness.track({ viewableItems: [{ key: "message_1" }] }));

    expect(screen.getByTestId("scope")).toHaveTextContent("live|314");
    expect(mockTreeMounts.current).toBe(1);

    act(() => liveness.track({ viewableItems: [{ key: "message_2" }] }));

    expect(screen.getByTestId("scope")).toHaveTextContent("live|314");
  });

  it("reads the block its row preloaded", () => {
    const hosted = [{ id: "block_9" }, { id: "block_1" }] as unknown as ReadonlyArray<HostedBlock>;
    hostedIn(new RowLiveness(), { rowKey: "message_1", width: 314, blocks: hosted });

    expect(mockHosted.current).toEqual({ block: hosted[1], mirror: undefined });
  });

  it("reads the Connect mirror its row preloaded", () => {
    const mirrors = [
      { id: "mirror_9" },
      { id: "mirror_1" },
    ] as unknown as ReadonlyArray<HostedMirror>;

    render(
      <BlockRowHostContext value={{ rowKey: "reply_1", width: 314, mirrors }}>
        <IntegrationBlockView attrs={{ ...ATTRS, blockId: "mirror_1" }} interactive />
      </BlockRowHostContext>,
    );

    expect(mockHosted.current).toEqual({ block: undefined, mirror: mirrors[1] });
  });

  it("reserves a remembered height while a block it has shown reloads", () => {
    mockData.current = { row: row(), failed: false };
    const first = show();

    fireEvent(screen.getByTestId("tree"), "layout", {
      nativeEvent: { layout: { x: 0, y: 0, width: 300, height: 240 } },
    });
    first.unmount();
    mockData.current = { row: undefined, failed: false };
    show();

    expect(
      StyleSheet.flatten(screen.getByTestId("integrationBlockPending").props.style).minHeight,
    ).toBe(240);
  });

  describe("stale refresh", () => {
    beforeEach(() => {
      jest.useFakeTimers({ now: 1_000_000 });
    });

    afterEach(() => {
      jest.useRealTimers();
    });

    it("refreshes an open block once it goes stale", () => {
      mockData.current = { row: row({ staleAfter: 1_005_000 }), failed: false };
      show();

      act(() => jest.advanceTimersByTime(4999));
      expect(mockActions.refresh).not.toHaveBeenCalled();
      act(() => jest.advanceTimersByTime(1));
      expect(mockActions.refresh).toHaveBeenCalledWith("block_1");
    });

    it("waits for a hosted row to go live before refreshing", () => {
      mockData.current = { row: row({ staleAfter: 1_005_000 }), failed: false };
      const liveness = new RowLiveness();
      hostedIn(liveness, { rowKey: "message_1", width: 314 });

      act(() => jest.advanceTimersByTime(10_000));
      expect(mockActions.refresh).not.toHaveBeenCalled();

      act(() => liveness.track({ viewableItems: [{ key: "message_1" }] }));
      act(() => jest.advanceTimersByTime(0));
      expect(mockActions.refresh).toHaveBeenCalledWith("block_1");
    });

    it("never refreshes from a feed preview, a final block or a mirror", () => {
      mockData.current = { row: row({ staleAfter: 1_005_000 }), failed: false };
      show(false);
      mockData.current = { row: row({ staleAfter: 1_005_000, final: true }), failed: false };
      show();
      mockData.current = { row: row({ staleAfter: 1_005_000, readOnly: true }), failed: false };
      show();

      act(() => jest.advanceTimersByTime(10_000));
      expect(mockActions.refresh).not.toHaveBeenCalled();
    });
  });
});
