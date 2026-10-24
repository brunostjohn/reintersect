/// <reference types="jest" />

import type { IntegrationBlockAttrs } from "@reintersect/tiptap/isomorphic";
import type { JSONContent } from "@tiptap/core";
import type { ReactNode } from "react";
import type { HostedBlock, HostedMirror } from "@/components/blocks/host/types";
import { render, screen } from "@testing-library/react-native";
import { ClampedContent } from "./FeedRowParts";

type MockResult = readonly [unknown, { readonly type: "unknown" | "complete" }];

interface MockContentOptions {
  readonly renderIntegrationBlock?: (attrs: IntegrationBlockAttrs) => ReactNode;
}

interface MockNode {
  readonly type: string;
  readonly attrs?: IntegrationBlockAttrs;
}

const mockQueried: { current: Array<string> } = { current: [] };

jest.mock("@reintersect/zero", () => {
  const named = (name: string) => () => ({ name });

  return {
    queries: {
      integrationBlocks: {
        byId: named("byId"),
        viewerValues: named("viewerValues"),
        tallies: named("tallies"),
      },
      integrationBlockMirrors: { byId: named("mirrorById") },
      circles: { myCircles: named("myCircles") },
      people: { typersMembers: named("typersMembers") },
    },
  };
});
jest.mock("@reintersect/database/zero/react", () => ({
  useQuery: (query: { name: string } | false): MockResult => {
    if (query) mockQueried.current.push(query.name);

    return query && query.name === "myCircles"
      ? [[], { type: "complete" }]
      : [undefined, { type: "unknown" }];
  },
}));
jest.mock("@reintersect/tiptap/react-native", () => {
  const { createContext, useContext } = jest.requireActual<typeof import("react")>("react");
  const { Text, View } = require("react-native");
  const Options = createContext<MockContentOptions>({});

  return {
    TiptapContentProvider: ({
      children,
      ...options
    }: MockContentOptions & { children: ReactNode }) => (
      <Options value={options}>{children}</Options>
    ),
    useTiptapContentOptions: () => useContext(Options),
    TiptapContent: ({ content }: { content: { content: ReadonlyArray<MockNode> } }) => {
      const { renderIntegrationBlock } = useContext(Options);

      return (
        <View>
          {content.content.map((node) =>
            node.attrs ? (
              <View key={node.attrs.blockId}>{renderIntegrationBlock?.(node.attrs)}</View>
            ) : null,
          )}
        </View>
      );
    },
    IntegrationBlockFallback: ({ title }: { title: string }) => (
      <Text testID="integrationBlockFallback">{title}</Text>
    ),
  };
});
jest.mock("@reintersect/ui-react-native", () => ({
  Text: require("react-native").Text,
  cn: (...classes: unknown[]) => classes.filter(Boolean).join(" "),
}));
jest.mock(
  "@react-native-masked-view/masked-view",
  () =>
    ({ children }: { children: ReactNode }) =>
      children,
);
jest.mock("@sentry/react-native", () => ({
  ErrorBoundary: ({ children }: { children: ReactNode }) => children,
}));
jest.mock("@/components/blocks/core/BlockUiTree", () => {
  const { Text } = require("react-native");

  return { BlockUiTree: ({ tree }: { tree: { title: string } }) => <Text>{tree.title}</Text> };
});
jest.mock("@/components/blocks/frame/BlockAttribution", () => ({ BlockAttribution: () => null }));
jest.mock("@/components/blocks/core/useInstalledApps", () => ({
  useInstalledApps: () => ({ attributionOf: () => undefined }),
}));
jest.mock("@/components/blocks/core/useBlockOpenLink", () => ({
  useBlockOpenLink: () => jest.fn(),
}));
jest.mock("@/components/blocks/host/useIntegrationBlockActions", () => ({
  useIntegrationBlockActions: () => ({
    dispatch: jest.fn(),
    setViewerValue: jest.fn(),
    reopen: jest.fn(),
    searchOptions: jest.fn(),
    refresh: jest.fn(),
  }),
}));
jest.mock("@/hooks/useMe", () => ({
  useMe: () => ({
    me: { id: "member_viewer", user: { name: "Viewer", image: null } },
    isAdminOrOwner: false,
  }),
}));
jest.mock("@/lib/member", () => ({ useMyMemberId: () => "member_viewer" }));
jest.mock("@/lib/apolloCdn", () => ({ wrapApollo: () => undefined }));
jest.mock("@/components/native/Icon", () => ({ Icon: () => null }));
jest.mock("@/components/native/NativeContextMenu", () => ({ useContextMenuLifted: () => false }));
jest.mock("@/components/Timestamp", () => ({ Timestamp: () => null }));
jest.mock("@/hooks/useTheme", () => ({
  useTheme: () => ({ background: "0 0% 100%", elevated: "0 0% 100%" }),
}));
jest.mock("@/lib/theme", () => ({ hslWithAlpha: () => "transparent" }));
jest.mock("expo-linear-gradient", () => ({ LinearGradient: () => null }));

const BLOCK_ATTRS = {
  blockId: "block_1",
  appId: "app_1",
  blockType: "poll",
  title: "Where should the offsite be?",
  summary: "Poll: 7 votes",
};

const MIRROR_ATTRS = {
  blockId: "mirror_1",
  appId: "app_1",
  blockType: "poll",
  title: "Lunch",
  summary: "Poll: 3 votes",
};

const CONTENT: JSONContent = {
  type: "doc",
  content: [
    { type: "integrationBlock", attrs: BLOCK_ATTRS },
    { type: "integrationBlock", attrs: MIRROR_ATTRS },
  ],
};

const BLOCK = {
  id: "block_1",
  revision: 1,
  final: false,
  tree: { title: "Preloaded poll" },
  summary: "Poll: 8 votes",
  reopenable: false,
  createdByMemberId: "member_author",
  teamId: "circle_1",
  staleAfter: null,
  audienceSlots: [],
  install: { kind: "Workspace", memberId: null },
  viewerValues: [{ input: "venue", value: ["lisbon"] }],
  tallies: [{ input: "venue", value: "lisbon", count: 8, voters: [] }],
} as unknown as HostedBlock;

const MIRROR = {
  id: "mirror_1",
  appName: "Acme Polls",
  appIconKey: null,
  appSystem: false,
  originWorkspaceName: "Acme",
  title: "Lunch",
  summary: "Poll: 4 votes",
  tree: { title: "Preloaded mirror" },
  revision: 1,
  final: false,
} as unknown as HostedMirror;

beforeEach(() => {
  mockQueried.current = [];
});

describe("ClampedContent", () => {
  it("paints the blocks and Connect mirrors its feed row preloaded without fetching them", () => {
    render(<ClampedContent id="post_1" content={CONTENT} blocks={[BLOCK]} mirrors={[MIRROR]} />);

    expect(screen.getByText("Preloaded poll")).toBeTruthy();
    expect(screen.getByText("Preloaded mirror")).toBeTruthy();
    expect(screen.queryByTestId("integrationBlockFallback")).toBeNull();
    expect(mockQueried.current).not.toContain("byId");
    expect(mockQueried.current).not.toContain("viewerValues");
    expect(mockQueried.current).not.toContain("tallies");
    expect(mockQueried.current).not.toContain("mirrorById");
  });

  it("reads a block its feed row did not preload on mount", () => {
    render(<ClampedContent id="post_1" content={CONTENT} />);

    expect(screen.getAllByTestId("integrationBlockFallback")).toHaveLength(2);
    expect(mockQueried.current).toContain("byId");
    expect(mockQueried.current).toContain("mirrorById");
  });
});
