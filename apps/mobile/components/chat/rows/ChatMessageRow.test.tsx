/// <reference types="jest" />

// biome-ignore-all lint/correctness/noUndeclaredVariables: the jest object is injected by the jest-expo runtime (typed via the reference above)

import type { ReactNode } from "react";
import type { MessageOptions } from "@/components/chat/model/chatRowFixtures";
import type { StreamCardSource } from "@/components/chat/model/rowSources";
import type { ChatMessageRow as ChatMessageRowModel } from "@/components/chat/model/types";
import type { ChatRowCallbacks, ChatRowChip } from "./types";
import { m } from "@reintersect/copy/messages";
import { fireEvent, render } from "@testing-library/react-native";
import { Text } from "react-native";
import {
  cardRow,
  citedRow,
  type FixturePerson,
  memberIdOf,
  messageSource,
  postIdOf,
  reactionRow,
} from "@/components/chat/model/chatRowFixtures";
import { messageRow } from "@/components/chat/model/rows";
import { markMenuClosed, markMenuOpen } from "@/components/menus/menuPressGuard";
import { clockTime } from "@/lib/calendarTime";
import { ChatMessageRow } from "./ChatMessageRow";

jest.mock("@reintersect/effect/schema", () =>
  jest.requireActual("@/components/chat/model/jestMocks").effectSchemaMock(),
);
jest.mock("@reintersect/zero/helpers", () =>
  jest.requireActual("@/components/chat/model/jestMocks").zeroHelpersMock(),
);
jest.mock("@reintersect/tiptap/isomorphic", () => ({
  ...jest.requireActual("@/components/chat/model/jestMocks").tiptapIsomorphicMock(),
  findAgentBlocks: () => [],
}));
jest.mock("@reintersect/tiptap/isomorphic/validators", () =>
  jest.requireActual("@/components/chat/model/jestMocks").tiptapValidatorsMock(),
);
jest.mock("@reintersect/tiptap/react-native", () =>
  jest.requireActual("./rowsJestMocks").tiptapNativeMock(),
);
jest.mock("@reintersect/ui-react-native", () => jest.requireActual("./rowsJestMocks").uiMock());
jest.mock("react-native-reanimated", () => jest.requireActual("./rowsJestMocks").reanimatedMock());
jest.mock("@/components/reactions/ReactionList", () =>
  jest.requireActual("./rowsJestMocks").reactionListMock(),
);
jest.mock("@/components/chat/tray/AttachmentTray", () =>
  jest.requireActual("./rowsJestMocks").trayMock(),
);
jest.mock("@/components/native/Icon", () => ({ Icon: () => null }));
jest.mock("@/components/AvatarWrapper", () => ({ AvatarWrapper: () => null }));
jest.mock("@/components/AvatarImage", () => ({ AvatarImage: () => null }));
jest.mock("@/components/Facehash", () => ({ Facehash: () => null, facehashInitials: () => "" }));
jest.mock("@/components/icons", () => ({ Logo: () => null }));
jest.mock("@/components/Blobatar", () => ({ Blobatar: () => null }));
jest.mock("@/components/connect/ExternalPersonAvatar", () => ({
  ExternalPersonAvatar: () => null,
}));
jest.mock("@/components/brand/ToolkitLogo", () => ({ toolkitLogoUrl: (slug: string) => slug }));
jest.mock("@/components/presence/PresenceAvatarFrame", () => ({
  PresenceAvatarFrame: jest.requireActual("./rowsJestMocks").childrenMock,
}));
jest.mock("@/components/profileCard/StatusGlyph", () => ({ StatusGlyph: () => null }));
jest.mock("@/lib/presence/context", () => ({
  usePresence: () => jest.requireActual("./rowsJestMocks").OFFLINE_PRESENCE_MOCK,
}));
jest.mock("@/lib/apolloCdn", () => ({
  ...jest.requireActual("@/components/chat/model/jestMocks").apolloCdnMock(),
  avatarRung: () => 128,
  entityImageUri: () => undefined,
}));
jest.mock("@/hooks/useAgentNoun", () => ({ useAgentNoun: () => ({ title: "Agent" }) }));
jest.mock("@/hooks/useTheme", () => ({
  useResolvedScheme: () => "light",
  useTheme: () => jest.requireActual("@reintersect/ui-react-native/theme").THEME.light,
}));
jest.mock("@/lib/member", () => ({ useMyMemberId: () => "member-theo" }));
jest.mock("@/lib/haptics", () => ({ haptics: { select: () => undefined } }));
jest.mock("expo-router", () => ({ useRouter: () => ({ push: jest.fn() }) }));

const KAI: FixturePerson = { id: "kai", name: "Kai Brennan", kind: "member" };
const THEO: FixturePerson = { id: "theo", name: "Theo Lindqvist", kind: "member" };
const CONTEXT = { viewerId: memberIdOf("theo"), teamSlug: "launch" };
const AT = Date.parse("2026-10-05T09:00:00.000Z");

interface MessageOverrides extends Partial<MessageOptions> {
  readonly card?: StreamCardSource;
}

const message = ({ card, ...overrides }: MessageOverrides = {}) =>
  messageRow(
    messageSource({
      id: "message-1",
      person: KAI,
      text: "Shipping the pricing page today",
      createdAt: AT,
      postId: null,
      filing: "machine",
      ...overrides,
    }),
    { ...CONTEXT, entryId: "entry-1", card },
  );

const filedMessage = () =>
  message({
    postId: postIdOf("pricing"),
    card: cardRow({
      conversation: "pricing",
      title: "Pricing page launch",
      titleSource: "person",
      phase: "discussing",
      phaseSource: "machine",
      phaseChangedAt: AT,
      createdAt: AT,
      lastMessageAt: AT,
      whereStands: null,
      starter: KAI,
      members: [],
      statusChanges: [],
      commentCount: 1,
      agreed: null,
      decided: false,
    }),
  });

const callbacks = (): ChatRowCallbacks => ({
  onPressAuthor: jest.fn(),
  onPressReplyTarget: jest.fn(),
  onToggleReaction: jest.fn(),
  onAddReaction: jest.fn(),
  onOpenConversation: jest.fn(),
  onPressStatus: jest.fn(),
  onJoinCall: jest.fn(),
  onOpenSummary: jest.fn(),
});

interface RenderOptions {
  readonly row: ChatMessageRowModel;
  readonly handlers: ChatRowCallbacks;
  readonly grouped?: boolean;
  readonly renderChip?: (row: ChatMessageRowModel, chip: ChatRowChip) => ReactNode;
}

const renderRow = ({ row, handlers, grouped = false, renderChip }: RenderOptions) =>
  render(
    <ChatMessageRow
      row={row}
      grouped={grouped}
      chip={row.conversation}
      isReplyTarget={false}
      flash={null}
      callbacks={handlers}
      slots={{ renderChip }}
    />,
  );

describe("ChatMessageRow", () => {
  it("shows the author, the time and the body on a group's first message", () => {
    const row = message();
    const screen = renderRow({ row, handlers: callbacks() });

    expect(screen.getByTestId("chatMessageHeader")).toBeTruthy();
    expect(screen.getByText(row.author.name)).toBeTruthy();
    expect(screen.getByText(clockTime(AT))).toBeTruthy();
    expect(screen.getByTestId("chatBody").props.children).toBe("Shipping the pricing page today");
  });

  it("drops the avatar and the header on grouped rows", () => {
    const screen = renderRow({ row: message(), handlers: callbacks(), grouped: true });

    expect(screen.queryByTestId("chatMessageHeader")).toBeNull();
    expect(screen.getByTestId("chatBody")).toBeTruthy();
  });

  it("marks an edited message", () => {
    const screen = renderRow({ row: message({ editedAt: AT + 60_000 }), handlers: callbacks() });

    expect(screen.getByText(m.sidebar_chrome_edited_label())).toBeTruthy();
  });

  it("opens the author's profile from the avatar", () => {
    const handlers = callbacks();
    const row = message();
    const screen = renderRow({ row, handlers });

    fireEvent.press(screen.getAllByRole("button", { name: row.author.name })[0]);

    expect(handlers.onPressAuthor).toHaveBeenCalledWith(row.author);
  });

  it("ignores the author tap that ends the long-press opening the message menu", () => {
    const handlers = callbacks();
    const row = message();
    const screen = renderRow({ row, handlers });

    markMenuOpen("message-menu");
    fireEvent.press(screen.getAllByRole("button", { name: row.author.name })[0]);
    markMenuClosed("message-menu");

    expect(handlers.onPressAuthor).not.toHaveBeenCalled();
  });

  it("jumps to the original message from the reply line", () => {
    const handlers = callbacks();
    const row = message({
      replyTo: citedRow({ id: "message-0", person: THEO, text: "Is it live?", createdAt: AT - 1 }),
    });
    const screen = renderRow({ row, handlers });

    fireEvent.press(screen.getByRole("button", { name: /Is it live\?/ }));

    expect(handlers.onPressReplyTarget).toHaveBeenCalledWith(
      expect.objectContaining({ kind: "message", messageId: "message-0" }),
    );
  });

  it("toggles a reaction with the row it belongs to", () => {
    const handlers = callbacks();
    const row = message({
      reactions: [reactionRow({ id: "reaction-1", emoji: "👀", person: THEO })],
    });
    const screen = renderRow({ row, handlers });

    fireEvent.press(screen.getByText("👀 1"));
    fireEvent.press(screen.getByLabelText(m.common_actions_add_reaction()));

    expect(handlers.onToggleReaction).toHaveBeenCalledWith(row, "👀", true);
    expect(handlers.onAddReaction).toHaveBeenCalledWith(row);
  });

  it("hands the topic chip slot its placement", () => {
    const row = filedMessage();
    const renderChip = (_row: ChatMessageRowModel, chip: ChatRowChip) => (
      <Text>{`${chip.label.title} in the ${chip.placement}`}</Text>
    );
    const first = renderRow({ row, handlers: callbacks(), renderChip });
    const grouped = renderRow({ row, handlers: callbacks(), renderChip, grouped: true });

    expect(first.getByText("Pricing page launch in the header")).toBeTruthy();
    expect(grouped.getByText("Pricing page launch in the line")).toBeTruthy();
  });
});
