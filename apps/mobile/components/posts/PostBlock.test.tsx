/// <reference types="jest" />

import type { PublicLinkEntry, PublicLinkSource } from "@reintersect/effect/publicLinks";
import type { NativeMenuItem } from "@/components/native/types";
import type { PostMenuPublicLink } from "./PostBlock";
import { m } from "@reintersect/copy/messages";
import { act, render } from "@testing-library/react-native";
import { PublicLinkSheetProvider } from "@/components/publicLinks/PublicLinkSheetProvider";
import { usePostMenu } from "./PostBlock";
import { postPublicLinkSource } from "./postPublicLinkSource";

interface FakeSheetProps {
  open: boolean;
  source: PublicLinkSource;
  entry: PublicLinkEntry;
}

interface PostMenu {
  share: readonly NativeMenuItem[];
}

const COMPLETE = { type: "complete" };

const mockLive = { flagOn: true, workspaceEnabled: true };
const mockSheet: { props?: FakeSheetProps } = {};
const mockMenu: { current?: PostMenu } = {};

jest.mock("@/hooks/useCircleChatFlag", () => ({
  useCircleChatFlag: () => true,
  useCircleChatEnabled: () => true,
}));
jest.mock("@sentry/react-native", () => ({ captureException: jest.fn() }));
jest.mock("expo-haptics", () => ({ notificationAsync: jest.fn(), NotificationFeedbackType: {} }));
jest.mock("expo-router", () => ({
  useRouter: () => ({ push: jest.fn(), back: jest.fn() }),
  usePathname: () => "/conversation/post-1",
}));
jest.mock("@reintersect/database/zero/react", () => ({
  useQuery: (query: string | false) => {
    if (query === "org") return [{ publicLinksEnabled: mockLive.workspaceEnabled }, COMPLETE];
    if (query === "circle") return [{ external: false }, COMPLETE];
    if (query === "myCircles") return [[], COMPLETE];

    return [undefined, COMPLETE];
  },
  useZero: () => ({ mutate: jest.fn() }),
}));
jest.mock("@reintersect/zero", () => ({
  queries: {
    circles: { myCircles: () => "myCircles", byId: () => "circle" },
    orgs: { current: () => "org" },
    publicLinks: { forSource: () => "link" },
  },
  mutators: {},
}));
jest.mock("@reintersect/zero/helpers", () =>
  jest.requireActual("../../../../packages/zero/src/helpers/turnState"),
);
jest.mock("@reintersect/tiptap/isomorphic", () => ({
  buildDocFromText: jest.fn(),
  plainTextFromContent: () => "",
  trimJsonContent: jest.fn(),
}));
jest.mock("@reintersect/tiptap/react-native", () => ({ TiptapContent: () => null }));
jest.mock("@reintersect/ui-react-native", () => ({ Text: require("react-native").Text }));
jest.mock("@/components/EditContentSheet", () => ({ useEditContentSheet: () => ({}) }));
jest.mock("@/components/nudges/ConversationNudge", () => ({ ConversationNudge: () => null }));
jest.mock("@/components/nudges/useConversationNudges", () => ({
  useConversationNudges: () => [],
}));
jest.mock("@/components/posts/DecisionPanel", () => ({ DecisionPanel: () => null }));
jest.mock("@/components/posts/FlashHighlight", () => ({ FlashHighlight: () => null }));
jest.mock("@/components/posts/PostActionBar", () => ({ PostActionBar: () => null }));
jest.mock("@/components/posts/PostActivityHeader", () => ({ PostActivityHeader: () => null }));
jest.mock("@/components/posts/PostAgentRuns", () => ({ PostAgentRuns: () => null }));
jest.mock("@/components/posts/PostBody", () => ({ PostBody: () => null }));
jest.mock("@/components/posts/PostCallsSection", () => ({ PostCallsSection: () => null }));
jest.mock("@/components/posts/PostResources", () => ({ PostResources: () => null }));
jest.mock("@/components/posts/PostToolbar", () => ({ PostToolbar: () => null }));
jest.mock("@/components/posts/AuthorIdentity", () => ({}));
jest.mock("@/components/posts/postContext", () => ({ usePost: jest.fn() }));
jest.mock("@/components/connect/useCircleConnection", () => ({
  useCircleConnection: () => ({ identity: undefined, complete: true }),
}));
jest.mock("@/components/publicLinks/PublicLinkSheet", () => ({
  PublicLinkSheet: (props: FakeSheetProps) => {
    mockSheet.props = props;
    return null;
  },
}));
jest.mock("@/hooks/publicLinks/usePublicLinksFlag", () => ({
  usePublicLinksFlag: () => ({ enabled: mockLive.flagOn, resolved: true }),
}));
jest.mock("@/hooks/useMe", () => ({ useMe: () => ({ isAdminOrOwner: false }) }));
jest.mock("@/hooks/usePostActivityRead", () => ({ usePostActivityRead: jest.fn() }));
jest.mock("@/hooks/useTimestamp", () => ({ useTimestamp: () => "2h" }));
jest.mock("@/lib/confirm", () => ({ confirmDestructive: jest.fn() }));
jest.mock("@/lib/member", () => ({ useMyMemberId: () => "member-1" }));
jest.mock("@/lib/optionalNativeModule", () => ({
  loadOptionalModule: () => ({ setStringAsync: jest.fn() }),
}));
jest.mock("@/lib/runMutation", () => ({ runMutation: jest.fn() }));
jest.mock("@/lib/toast", () => ({ showToast: jest.fn() }));

const MEMBER_POST = {
  id: "post-1",
  teamId: "circle-1",
  legacyCommentCount: 0,
  legacyEventCount: 0,
  legacyAppEventCount: 0,
  lastAppActivityAt: null,
  counts: {
    id: "post-1",
    commentCount: 4,
    eventCount: 4,
    appEventCount: 0,
    lastAppEventAt: null,
    updatedAt: 0,
  },
  appStreamId: null,
  author: { kind: "member" },
};

const MenuProbe = ({ publicLink }: { publicLink: PostMenuPublicLink }) => {
  mockMenu.current = usePostMenu({
    postId: "post-1",
    teamSlug: "design",
    title: undefined,
    isSubscribed: false,
    isMine: false,
    publicLink,
  });

  return null;
};

const renderMenu = (publicLink: PostMenuPublicLink) =>
  render(
    <PublicLinkSheetProvider>
      <MenuProbe publicLink={publicLink} />
    </PublicLinkSheetProvider>,
  );

const shareLabels = () => mockMenu.current?.share.map(({ label }) => label);

beforeEach(() => {
  mockLive.flagOn = true;
  mockLive.workspaceEnabled = true;
  mockSheet.props = undefined;
  mockMenu.current = undefined;
});

it("offers Share publicly after Share conversation and opens the sheet from the toolbar", () => {
  const source = postPublicLinkSource(MEMBER_POST);
  renderMenu({ source, entry: "post_menu" });

  expect(shareLabels()).toEqual([
    m.common_actions_copy_link(),
    m.common_actions_share_conversation(),
    m.public_links_menu_share(),
  ]);

  act(() => mockMenu.current?.share[2]?.onPress?.());
  expect(mockSheet.props).toMatchObject({ open: true, source, entry: "post_menu" });
});

it("opens the sheet from the feed long-press with the feed entry", () => {
  const source = postPublicLinkSource(MEMBER_POST);
  renderMenu({ source, entry: "feed_menu" });

  act(() => mockMenu.current?.share[2]?.onPress?.());
  expect(mockSheet.props).toMatchObject({ source, entry: "feed_menu" });
});

it("leaves Share publicly out while the workspace has public links off", () => {
  mockLive.workspaceEnabled = false;
  renderMenu({ source: postPublicLinkSource(MEMBER_POST), entry: "post_menu" });

  expect(shareLabels()).not.toContain(m.public_links_menu_share());
});

it("leaves Share publicly out while the flag is off", () => {
  mockLive.flagOn = false;
  renderMenu({ source: postPublicLinkSource(MEMBER_POST), entry: "feed_menu" });

  expect(shareLabels()).not.toContain(m.public_links_menu_share());
});

it.each([
  ["an app stream conversation", { appStreamId: "stream-1" }],
  ["an app's post", { author: { kind: "app" } }],
  ["an agent's post", { author: { kind: "agent" } }],
])("never offers Share publicly on %s", (_, overrides) => {
  renderMenu({
    source: postPublicLinkSource({ ...MEMBER_POST, ...overrides }),
    entry: "feed_menu",
  });

  expect(shareLabels()).toEqual([
    m.common_actions_copy_link(),
    m.common_actions_share_conversation(),
  ]);
});
