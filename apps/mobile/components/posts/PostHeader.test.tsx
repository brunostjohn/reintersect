/// <reference types="jest" />

import type { PublicLinkEntry, PublicLinkSource } from "@reintersect/effect/publicLinks";
import type { BuildPostMenuItemsOptions } from "./PostHeader";
import { m } from "@reintersect/copy/messages";
import { render, screen } from "@testing-library/react-native";
import { buildPostMenuItems, PostHeader } from "./PostHeader";

interface ChipProps {
  source: PublicLinkSource;
  entry: PublicLinkEntry;
}

const mockChip: { props?: ChipProps } = {};
const mockPost: { current: Record<string, unknown> } = { current: {} };

jest.mock("@reintersect/ui-react-native", () => ({ Text: require("react-native").Text }));
jest.mock("@reintersect/zero/helpers", () =>
  jest.requireActual("../../../../packages/zero/src/helpers/turnState"),
);
jest.mock("@/lib/optionalNativeModule", () => ({
  loadOptionalModule: () => ({ setStringAsync: jest.fn() }),
}));
jest.mock("@/hooks/useTimestamp", () => ({ useTimestamp: () => "2h" }));
jest.mock("@/components/posts/postContext", () => ({
  usePost: () => ({ post: mockPost.current }),
}));
jest.mock("@/components/posts/AuthorIdentity", () => ({
  AuthorAvatar: () => null,
  AuthorChip: () => null,
  authorName: () => "Ada Lovelace",
  authorSubtitle: () => undefined,
}));
jest.mock("@/components/publicLinks/PublicLinkChip", () => ({
  PublicLinkChip: (props: ChipProps) => {
    const { Text: MockText } = require("react-native");
    mockChip.props = props;
    return <MockText testID="publicLinkChip">Public</MockText>;
  },
}));

const SHARE_PUBLICLY = { icon: "globe" as const, label: "Share publicly", onPress: jest.fn() };

const menuOptions = (
  overrides: Partial<BuildPostMenuItemsOptions> = {},
): BuildPostMenuItemsOptions => ({
  canEdit: true,
  canCopyLink: true,
  canDelete: true,
  canInvite: true,
  canToggleRead: true,
  canToggleSubscription: true,
  isSubscribed: false,
  isUnread: false,
  sharePublicly: null,
  onEdit: jest.fn(),
  onCopyLink: jest.fn(),
  onShare: jest.fn(),
  onInvite: jest.fn(),
  onToggleSubscription: jest.fn(),
  onToggleRead: jest.fn(),
  onDelete: jest.fn(),
  ...overrides,
});

const labels = (items: readonly { label: string }[]) => items.map(({ label }) => label);

beforeEach(() => {
  mockChip.props = undefined;
  mockPost.current = {
    id: "post-1",
    teamId: "circle-1",
    legacyCommentCount: 0,
    legacyEventCount: 0,
    legacyAppEventCount: 0,
    lastAppActivityAt: null,
    counts: {
      id: "post-1",
      commentCount: 3,
      eventCount: 3,
      appEventCount: 0,
      lastAppEventAt: null,
      updatedAt: 0,
    },
    appStreamId: null,
    author: { kind: "member" },
    createdAt: 0,
    editedAt: null,
  };
});

describe("buildPostMenuItems", () => {
  it("offers Share publicly right after Share conversation", () => {
    const menu = buildPostMenuItems(menuOptions({ sharePublicly: SHARE_PUBLICLY }));

    expect(labels(menu.share)).toEqual([
      m.common_actions_copy_link(),
      m.common_actions_share_conversation(),
      "Share publicly",
      m.common_labels_invite_people(),
    ]);
    expect(menu.share[2]).toBe(SHARE_PUBLICLY);
  });

  it("leaves Share publicly out when the person cannot share the post", () => {
    const menu = buildPostMenuItems(menuOptions());

    expect(labels(menu.share)).toEqual([
      m.common_actions_copy_link(),
      m.common_actions_share_conversation(),
      m.common_labels_invite_people(),
    ]);
  });
});

describe("PostHeader", () => {
  it("shows the Public chip before the time with the post as its source", () => {
    render(<PostHeader />);

    expect(screen.getByTestId("publicLinkChip")).toBeTruthy();
    expect(mockChip.props).toEqual({
      source: {
        kind: "post",
        postId: "post-1",
        teamId: "circle-1",
        replyCount: 3,
        unsupported: false,
      },
      entry: "post_chip",
    });

    const tree = JSON.stringify(screen.toJSON());

    expect(tree.indexOf("publicLinkChip")).toBeLessThan(tree.indexOf('"2h"'));
  });
});
