/// <reference types="jest" />

import type { IntegrationBlockAttrs } from "@reintersect/tiptap/isomorphic";
import type { ReactNode } from "react";
import type { HostedBlock, HostedMirror } from "@/components/blocks/host/types";
import type { Post, Reply, ThreadBlocks, ThreadTargetState } from "./postContext";
import { render, screen } from "@testing-library/react-native";
import { PostBody } from "./PostBody";
import { PostProvider } from "./postContext";
import { ReplyCard } from "./ReplyCard";

type MockResult = readonly [unknown, { readonly type: "unknown" | "complete" }];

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
  const { Text } = require("react-native");

  return {
    TiptapContentProvider: ({ children }: { children: ReactNode }) => children,
    useTiptapContentOptions: () => ({}),
    IntegrationBlockFallback: ({ title }: { title: string }) => (
      <Text testID="integrationBlockFallback">{title}</Text>
    ),
  };
});
jest.mock("@reintersect/ui-react-native", () => ({
  Text: require("react-native").Text,
  cn: (...classes: unknown[]) => classes.filter(Boolean).join(" "),
}));
jest.mock("@sentry/react-native", () => ({
  ErrorBoundary: ({ children }: { children: ReactNode }) => children,
}));
jest.mock("@/components/textReactions/TextReactionBody", () => {
  const { View } = require("react-native");

  return {
    TextReactionBody: ({ content }: { content: { content: ReadonlyArray<MockNode> } }) => {
      const { renderIntegrationBlock } = require("@/components/blocks/host/IntegrationBlockView");

      return (
        <View>
          {content.content.map((node) =>
            node.attrs ? (
              <View key={node.attrs.blockId}>{renderIntegrationBlock(node.attrs)}</View>
            ) : null,
          )}
        </View>
      );
    },
  };
});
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
jest.mock("@/lib/haptics", () => ({ haptics: { select: () => undefined } }));
jest.mock("@/components/native/Icon", () => ({ Icon: () => null }));
jest.mock("@/components/connect/CircleConnectionProvider", () => ({
  CircleConnectionProvider: ({ children }: { children: ReactNode }) => children,
}));
jest.mock("@/components/chatArchive/PostImportOrigin", () => ({ PostImportOrigin: () => null }));
jest.mock("@/components/native/NativeContextMenu", () => ({
  NativeContextMenu: ({ children }: { children: ReactNode }) => children,
}));
jest.mock("@/components/posts/AuthorIdentity", () => {
  const { Option } = require("effect");

  return {
    authorIdentity: () => Option.none(),
    authorName: () => "Ada",
    hasAuthorChip: () => false,
  };
});
jest.mock("@/components/posts/CommentReactions", () => ({ CommentReactions: () => null }));
jest.mock("@/components/posts/ReplyHeader", () => ({ ReplyHeader: () => null }));
jest.mock("@/components/posts/ReplyHint", () => ({ ReplyHint: () => null }));
jest.mock("@/components/posts/replyMenu", () => ({ useCommentMenuItems: () => () => [] }));
jest.mock("@/components/reactions/ReactionActorsSheet", () => ({
  ReactionActorsSheet: () => null,
}));
jest.mock("@/components/TypingIndicator", () => ({ TypingIndicator: () => null }));

const blockNode = (blockId: string, title: string) => ({
  type: "integrationBlock",
  attrs: { blockId, appId: "app_1", blockType: "poll", title, summary: "Poll" },
});

const mirrorOf = (id: string, title: string) =>
  ({
    id,
    appName: "Acme Polls",
    appIconKey: null,
    appSystem: false,
    originWorkspaceName: "Acme",
    title,
    summary: "Poll",
    tree: { title },
    revision: 1,
    final: false,
  }) as unknown as HostedMirror;

const BLOCK = {
  id: "block_1",
  revision: 1,
  final: false,
  tree: { title: "Body poll" },
  summary: "Poll",
  reopenable: false,
  createdByMemberId: "member_author",
  teamId: "circle_1",
  staleAfter: null,
  audienceSlots: [],
  install: { kind: "Workspace", memberId: null },
  viewerValues: [{ input: "venue", value: ["lisbon"] }],
  tallies: [{ input: "venue", value: "lisbon", count: 3, voters: [] }],
} as unknown as HostedBlock;

const POST = {
  id: "post_1",
  teamId: "circle_1",
  content: {
    type: "doc",
    content: [blockNode("block_1", "Body poll"), blockNode("mirror_body", "Body mirror")],
  },
  reactions: [],
  subscribers: null,
  team: null,
} as unknown as Post;

const REPLY = {
  id: "reply_1",
  repliesToId: null,
  authorId: "member_peer",
  author: null,
  internal: false,
  createdAt: 0,
  editedAt: null,
  triggeredByMemberId: null,
  subscribers: null,
  reactions: [],
  integrationBlocks: [],
  content: { type: "doc", content: [blockNode("mirror_reply", "Reply mirror")] },
} as unknown as Reply;

const THREAD_BLOCKS = {
  id: "post_1",
  integrationBlocks: [BLOCK],
  integrationBlockMirrors: [
    mirrorOf("mirror_body", "Body mirror"),
    mirrorOf("mirror_reply", "Reply mirror"),
  ],
} as unknown as ThreadBlocks;

const THREAD: ThreadTargetState = {
  threadTarget: null,
  setThreadTarget: () => undefined,
  threadSignal: 0,
};

const inThread = (threadBlocks: ThreadBlocks, children: ReactNode) =>
  render(
    <PostProvider post={POST} threadBlocks={threadBlocks} thread={THREAD}>
      {children}
    </PostProvider>,
  );

const expectNoBlockFetch = () => {
  expect(mockQueried.current).not.toContain("byId");
  expect(mockQueried.current).not.toContain("viewerValues");
  expect(mockQueried.current).not.toContain("tallies");
  expect(mockQueried.current).not.toContain("mirrorById");
};

beforeEach(() => {
  mockQueried.current = [];
});

describe("thread blocks", () => {
  it("paints the post body's block and Connect mirror from the thread's preload", () => {
    inThread(THREAD_BLOCKS, <PostBody />);

    expect(screen.getByText("Body poll")).toBeTruthy();
    expect(screen.getByText("Body mirror")).toBeTruthy();
    expect(screen.queryByTestId("integrationBlockFallback")).toBeNull();
    expectNoBlockFetch();
  });

  it("paints a reply's Connect mirror from the thread's preload", () => {
    inThread(THREAD_BLOCKS, <ReplyCard rowKey="reply_1" reply={REPLY} />);

    expect(screen.getByText("Reply mirror")).toBeTruthy();
    expect(screen.queryByTestId("integrationBlockFallback")).toBeNull();
    expectNoBlockFetch();
  });

  it("reads the body's blocks on mount until the thread's preload lands", () => {
    inThread(undefined, <PostBody />);

    expect(screen.getAllByTestId("integrationBlockFallback")).toHaveLength(2);
    expect(mockQueried.current).toContain("byId");
    expect(mockQueried.current).toContain("mirrorById");
  });
});
