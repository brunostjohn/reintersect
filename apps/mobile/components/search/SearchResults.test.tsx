/// <reference types="jest" />

import type { OpenHandlers, RecordSearchSelection } from "@/components/search/types";
import type { SearchSections } from "@/lib/meilisearch/types";
import { m } from "@reintersect/copy/messages";
import { fireEvent, render } from "@testing-library/react-native";
import { View } from "react-native";
import { SearchListRow } from "./SearchResults";
import { useSearchResultItems, useSearchRowContext } from "./useSearchItems";

const mockPush = jest.fn();

jest.mock("@reintersect/ui-react-native", () => ({
  Text: require("react-native").Text,
  cn: (...classes: unknown[]) => classes.filter(Boolean).join(" "),
}));
jest.mock("@reintersect/database/zero/react", () => ({
  useQuery: () => [[], { type: "complete" }],
}));
jest.mock("@reintersect/zero", () => ({
  queries: { circles: { myCircles: () => undefined } },
}));
jest.mock("@/lib/haptics", () => ({ haptics: { tap: jest.fn() } }));
jest.mock("expo-router", () => ({ useRouter: () => ({ push: mockPush }) }));
jest.mock("@/components/AvatarWrapper", () => ({ AvatarWrapper: () => null }));
jest.mock("@/components/native/Icon", () => ({ Icon: () => null }));
jest.mock("@/components/brand/BrandLogo", () => ({ BrandLogo: () => null }));
jest.mock("@/components/Blobatar", () => {
  const { createElement } = jest.requireActual<typeof import("react")>("react");
  const native = jest.requireActual<typeof import("react-native")>("react-native");

  return {
    Blobatar: ({ id }: { id: string }) => createElement(native.View, { testID: `blobatar-${id}` }),
  };
});
jest.mock("@/hooks/useAgentNoun", () => ({
  useAgentNoun: () => ({ title: "Agent", titlePlural: "Agents", lower: "agent" }),
}));
jest.mock("@/components/circleChat/useCircleChatIntent", () => ({
  useCircleChatIntentById: () => jest.fn(),
  useDmChatIntent: () => jest.fn(),
}));
jest.mock("@/components/search/RecentSearches", () => ({
  RecentRow: () => null,
  RecentsTop: () => null,
  SearchActionRow: () => null,
}));

interface ResultsProps {
  sections: SearchSections;
  open: OpenHandlers;
  recordSearch: (selection: RecordSearchSelection) => void;
}

const SearchResults = ({ sections, open, recordSearch }: ResultsProps) => {
  const results = useSearchResultItems(sections);
  const context = useSearchRowContext({
    open,
    recordSearch,
    onShowAllPeople: results.showAllPeople,
    query: "",
    scope: "everything",
    agents: false,
    onRetry: jest.fn(),
    prefetch: { memberships: [], preloadConversation: jest.fn(), preloadAgent: jest.fn() },
  });

  return (
    <View>
      {results.items.map((item) => (
        <SearchListRow key={item.key} item={item} context={context} />
      ))}
    </View>
  );
};

const emptySections = (): SearchSections => ({
  circles: [],
  comments: [],
  members: [],
  posts: [],
  decisions: [],
  assets: [],
  assetParts: [],
  links: [],
  agentConversations: [],
  calls: [],
  importedMessages: [],
});

const openHandlers = () => ({
  openCircle: jest.fn(),
  openPerson: jest.fn(),
  openPost: jest.fn(),
  openReply: jest.fn(),
  openDecision: jest.fn(),
  openFile: jest.fn(),
  openVideo: jest.fn(),
  openAgent: jest.fn(),
  openLink: jest.fn(),
  openChatArchive: jest.fn(),
});

it("opens the exact reply and decision rather than just their parent post", () => {
  const open = openHandlers();
  const sections = {
    ...emptySections(),
    comments: [
      {
        id: "reply-1",
        postId: "post-1",
        parentId: "reply-parent",
        contentWithoutMarkdown: "Precise reply",
        createdAt: 1_700_000_000,
        circle: { emoji: "🟢", name: "Circle" },
        post: { id: "post-1", titleWithoutMarkdown: "Parent conversation" },
      },
    ],
    decisions: [
      {
        id: "decision-1",
        postId: "post-1",
        title: "Approved direction",
        summary: "Decision summary",
      },
    ],
  } as unknown as SearchSections;
  const screen = render(<SearchResults sections={sections} open={open} recordSearch={jest.fn()} />);
  fireEvent.press(screen.getByText("Precise reply"));
  fireEvent.press(screen.getByText("Approved direction"));
  expect(open.openReply).toHaveBeenCalledWith("post-1", "reply-1", "reply-parent");
  expect(open.openDecision).toHaveBeenCalledWith("post-1", "decision-1");
  expect(open.openPost).not.toHaveBeenCalled();
});

it("leaves out a reply the index could not join to its conversation and circle", () => {
  const sections = {
    ...emptySections(),
    comments: [
      {
        id: "reply-2",
        postId: "post-2",
        contentWithoutMarkdown: "Unplaced reply",
        createdAt: 1_700_000_000,
        circle: {},
        post: {},
      },
    ],
  } as unknown as SearchSections;
  const screen = render(
    <SearchResults sections={sections} open={openHandlers()} recordSearch={jest.fn()} />,
  );
  expect(screen.queryByText("Unplaced reply")).toBeNull();
});

it("opens a matched document page and a matched video moment", () => {
  const open = openHandlers();
  const sections = {
    ...emptySections(),
    assetParts: [
      {
        id: "part-1",
        fileUploadId: "file-1",
        kind: "page",
        number: 4,
        label: "Page 4",
        fileName: "plan.pdf",
      },
      {
        id: "part-3",
        fileUploadId: "file-1",
        kind: "page",
        number: 8,
        label: "Page 8",
        fileName: "plan.pdf",
      },
      {
        id: "part-2",
        fileUploadId: "file-2",
        kind: "segment",
        number: 2,
        label: "00:42",
        startMs: 42_000,
        fileName: "review.mp4",
      },
    ],
  } as unknown as SearchSections;
  const screen = render(<SearchResults sections={sections} open={open} recordSearch={jest.fn()} />);
  fireEvent.press(screen.getByText("plan.pdf"));
  fireEvent.press(screen.getByText("review.mp4"));
  expect(open.openFile).toHaveBeenCalledWith("file-1", 4);
  expect(open.openVideo).toHaveBeenCalledWith("file-2", 42_000);
});

it("opens the conversation behind a call moment and an opened imported message", () => {
  const open = openHandlers();
  const recordSearch = jest.fn();
  const sections = {
    ...emptySections(),
    calls: [
      {
        id: "turn-1",
        kind: "turn",
        callId: "call-1",
        postId: "post-call",
        teamSlug: "circle",
        title: "Weekly sync",
        text: "We ship on Friday",
        createdAt: 1_700_000_000_000,
        speakerName: "Ada",
        summaryKind: null,
        segmentSeq: 3,
        messageId: null,
      },
    ],
    importedMessages: [
      {
        id: "slack-1",
        provider: "slack",
        sourceChannelName: "general",
        authorName: "Grace",
        text: "Imported thread",
        postId: "post-slack",
        createdAt: 1_700_000_000,
        circle: { emoji: "🟢", name: "Circle", slug: "circle" },
      },
      {
        id: "discord-2",
        provider: "discord",
        sourceChannelName: "random",
        authorName: "Linus",
        text: "Archived only",
        createdAt: 1_700_000_100,
        circle: { emoji: "🟢", name: "Circle", slug: "circle" },
      },
    ],
  } as unknown as SearchSections;
  const screen = render(
    <SearchResults sections={sections} open={open} recordSearch={recordSearch} />,
  );
  fireEvent.press(screen.getByText("We ship on Friday"));
  fireEvent.press(screen.getByText("Imported thread"));
  fireEvent.press(screen.getByText("Archived only"));
  expect(screen.getByText("Imported from Slack")).toBeTruthy();
  expect(screen.getByText("Imported from Discord")).toBeTruthy();
  expect(
    screen.getByText(
      new RegExp(
        `^#general · Grace · .+ · 🟢 Circle · ${m.palette_row_slack_opened_as_conversation()}$`,
      ),
    ),
  ).toBeTruthy();
  expect(screen.getByText(/^#random · Linus · .+ · 🟢 Circle$/)).toBeTruthy();
  expect(open.openPost).toHaveBeenNthCalledWith(1, "post-call");
  expect(open.openPost).toHaveBeenNthCalledWith(2, "post-slack");
  expect(open.openChatArchive).toHaveBeenCalledWith({
    messageId: "discord-2",
    provider: "discord",
    slug: "circle",
  });
  expect(recordSearch).toHaveBeenCalledWith({ postId: "post-call", type: "post" });
});

it("marks a call moment whose speaker the voice match only guessed", () => {
  const sections = {
    ...emptySections(),
    calls: [
      {
        id: "turn-2",
        kind: "turn",
        callId: "call-2",
        postId: "post-call",
        teamSlug: "circle",
        title: "Weekly sync",
        text: "The deck is ready",
        createdAt: 1_700_000_000_000,
        speakerName: "Ada",
        speakerProbable: true,
        summaryKind: null,
        segmentSeq: 4,
        messageId: null,
      },
    ],
  } as unknown as SearchSections;
  const screen = render(
    <SearchResults sections={sections} open={openHandlers()} recordSearch={jest.fn()} />,
  );

  expect(screen.getByText(m.calls_recap_voice_probably({ name: "Ada" }))).toBeTruthy();
});

it("gives each agent chat its own blobatar and opens that chat", () => {
  const open = openHandlers();
  const sections = {
    ...emptySections(),
    agentConversations: [
      { id: "chat-1", title: "Launch plan", updatedAt: 1_700_000_000 },
      { id: "chat-2", title: "Hiring loop", updatedAt: 1_700_000_100 },
    ],
  } as unknown as SearchSections;
  const screen = render(<SearchResults sections={sections} open={open} recordSearch={jest.fn()} />);
  expect(screen.getByTestId("blobatar-chat-1")).toBeTruthy();
  expect(screen.getByTestId("blobatar-chat-2")).toBeTruthy();
  fireEvent.press(screen.getByText("Hiring loop"));
  expect(open.openAgent).toHaveBeenCalledWith("chat-2");
});

it("lists people naturally with exact name matches first and folds a long list", () => {
  const member = (id: string, name: string, wholeName = false) => ({
    id,
    name,
    _matchesPosition: { name: [{ start: 0, length: wholeName ? name.length : 4 }] },
  });
  const sections = {
    ...emptySections(),
    members: [
      member("m12", "Test User 12"),
      member("m2", "Test User 2"),
      member("m10", "Test User 10"),
      member("m1", "Test User 1"),
      member("m3", "Test User 3"),
      member("mt", "Test", true),
    ],
  } as unknown as SearchSections;
  const screen = render(
    <SearchResults sections={sections} open={openHandlers()} recordSearch={jest.fn()} />,
  );
  const names = () =>
    screen
      .getAllByRole("button")
      .flatMap(({ props }) => (props.accessibilityLabel ? [props.accessibilityLabel] : []));

  expect(names()).toEqual(["Test", "Test User 1", "Test User 2", "Test User 3"]);
  fireEvent.press(screen.getByTestId("searchPeopleShowAll"));
  expect(names()).toEqual([
    "Test",
    "Test User 1",
    "Test User 2",
    "Test User 3",
    "Test User 10",
    "Test User 12",
  ]);
});

it("names an external author with their workspace", () => {
  const sections = {
    ...emptySections(),
    comments: [
      {
        id: "reply-ext",
        postId: "post-ext",
        authorKind: "external",
        authorName: "Ada Lovelace",
        authorWorkspaceName: "Review v9 Guild",
        contentWithoutMarkdown: "Tokens look good",
        createdAt: 1_700_000_000,
        circle: { emoji: "🎮", name: "Discord" },
        post: { id: "post-ext", titleWithoutMarkdown: "Colour tokens" },
      },
    ],
  } as unknown as SearchSections;
  const screen = render(
    <SearchResults sections={sections} open={openHandlers()} recordSearch={jest.fn()} />,
  );

  expect(screen.getByText("Ada Lovelace")).toBeTruthy();
  expect(screen.getByText("Review v9 Guild")).toBeTruthy();
  expect(
    screen.getByText(new RegExp(`^${m.palette_row_post_byline_suffix({ circle: "🎮 Discord" })}`)),
  ).toBeTruthy();
});

it("opens a mirrored call in its conversation instead of a recap", () => {
  const open = openHandlers();
  const sections = {
    ...emptySections(),
    calls: [
      {
        id: "callmirror_mirror-1",
        kind: "call",
        callId: "mirror-1",
        postId: "post-mirror",
        teamSlug: "circle",
        title: "Partner sync",
        text: "Partner sync",
        createdAt: 1_700_000_000_000,
        speakerName: null,
        summaryKind: null,
        segmentSeq: null,
        messageId: null,
      },
    ],
  } as unknown as SearchSections;
  const screen = render(<SearchResults sections={sections} open={open} recordSearch={jest.fn()} />);

  fireEvent.press(screen.getByText("Partner sync"));

  expect(mockPush).toHaveBeenCalledWith({
    pathname: "/conversation/[id]",
    params: { call: "mirror-1", id: "post-mirror" },
  });
  expect(open.openPost).not.toHaveBeenCalled();
});
