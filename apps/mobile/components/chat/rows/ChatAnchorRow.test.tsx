/// <reference types="jest" />

// biome-ignore-all lint/correctness/noUndeclaredVariables: the jest object is injected by the jest-expo runtime (typed via the reference above)

import type { CardOptions, FixturePerson } from "@/components/chat/model/chatRowFixtures";
import type { StreamSource } from "@/components/chat/model/rowSources";
import type { ChatAnchorRow as ChatAnchorRowModel } from "@/components/chat/model/types";
import type { ChatRowCallbacks } from "./types";
import { m } from "@reintersect/copy/messages";
import { fireEvent, render } from "@testing-library/react-native";
import {
  cardRow,
  memberIdOf,
  memberRow,
  postCountsOf,
} from "@/components/chat/model/chatRowFixtures";
import { streamRow } from "@/components/chat/model/rows";
import { ChatAnchorRow } from "./ChatAnchorRow";
import { statusChipLabel } from "./statusChipLabel";

jest.mock("@reintersect/effect/schema", () =>
  jest.requireActual("@/components/chat/model/jestMocks").effectSchemaMock(),
);
jest.mock("@reintersect/zero/helpers", () =>
  jest.requireActual("@/components/chat/model/jestMocks").zeroHelpersMock(),
);
jest.mock("@reintersect/tiptap/isomorphic", () =>
  jest.requireActual("@/components/chat/model/jestMocks").tiptapIsomorphicMock(),
);
jest.mock("@reintersect/tiptap/isomorphic/validators", () =>
  jest.requireActual("@/components/chat/model/jestMocks").tiptapValidatorsMock(),
);
jest.mock("@reintersect/ui-react-native", () => jest.requireActual("./rowsJestMocks").uiMock());
jest.mock("react-native-reanimated", () => jest.requireActual("./rowsJestMocks").reanimatedMock());
jest.mock("react-native-svg", () => ({ __esModule: true, default: () => null, Path: () => null }));
jest.mock(
  "@react-native-masked-view/masked-view",
  () => jest.requireActual("./rowsJestMocks").childrenMock,
);
jest.mock("@/components/reactions/ReactionList", () =>
  jest.requireActual("./rowsJestMocks").reactionListMock(),
);
jest.mock("@/components/native/Icon", () => ({ Icon: () => null }));
jest.mock("@/components/AvatarWrapper", () => ({ AvatarWrapper: () => null }));
jest.mock("@/components/AvatarImage", () => ({ AvatarImage: () => null }));
jest.mock("@/components/Facehash", () => ({ Facehash: () => null, facehashInitials: () => "" }));
jest.mock("@/components/icons", () => ({ Logo: () => null }));
jest.mock("@/components/connect/ExternalPersonAvatar", () => ({
  ExternalPersonAvatar: () => null,
}));
jest.mock("@/components/brand/ToolkitLogo", () => ({ toolkitLogoUrl: (slug: string) => slug }));
jest.mock("@/components/presence/PresenceAvatarFrame", () => ({
  PresenceAvatarFrame: jest.requireActual("./rowsJestMocks").childrenMock,
}));
jest.mock("@/lib/apolloCdn", () => ({
  ...jest.requireActual("@/components/chat/model/jestMocks").apolloCdnMock(),
  avatarRung: () => 128,
  entityImageUri: () => undefined,
}));
jest.mock("@/hooks/useTheme", () => ({
  useResolvedScheme: () => "light",
  useTheme: () => ({ mutedForeground: "hsl(240 3.8% 46.1%)" }),
}));
jest.mock("@/hooks/useAgentNoun", () => ({ useAgentNoun: () => ({ title: "Agent" }) }));
jest.mock("@/lib/member", () => ({ useMyMemberId: () => "member-theo" }));

const KAI: FixturePerson = { id: "kai", name: "Kai Brennan", kind: "member" };
const ADA: FixturePerson = { id: "ada", name: "Ada Okafor", kind: "member" };
const CONTEXT = { viewerId: memberIdOf("theo"), teamSlug: "launch" };
const AT = Date.parse("2026-10-05T09:00:00.000Z");

const card = (overrides: Partial<CardOptions> = {}) =>
  cardRow({
    conversation: "typing",
    title: "Typing indicators acting weird",
    titleSource: "person",
    phase: "waiting",
    phaseSource: "machine",
    phaseChangedAt: AT,
    createdAt: AT,
    lastMessageAt: AT,
    whereStands: null,
    starter: KAI,
    members: [
      { memberId: memberIdOf("ada"), participant: true, waitingOn: false, member: memberRow(ADA) },
    ],
    statusChanges: [],
    commentCount: 3,
    agreed: null,
    decided: false,
    ...overrides,
  });

const anchor = (overrides: Partial<CardOptions> = {}, commentCount = 3) => {
  const anchorCard = card(overrides);
  const entry: StreamSource = {
    id: "entry-anchor",
    kind: "conversation",
    createdAt: AT,
    post: {
      id: anchorCard.id,
      content: {
        type: "doc",
        content: [
          { type: "paragraph", content: [{ type: "text", text: "They flicker on reconnect" }] },
        ],
      },
      ...postCountsOf(anchorCard.id, commentCount),
      authorId: memberIdOf("kai"),
      card: anchorCard,
      reactions: [],
    },
  };
  const row = streamRow(entry, CONTEXT);

  if (row?.kind !== "anchor") throw new Error("Expected an anchor row");

  return row;
};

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

const renderAnchor = (row: ChatAnchorRowModel, handlers: ChatRowCallbacks) =>
  render(<ChatAnchorRow row={row} flash={null} callbacks={handlers} now={AT} />);

describe("ChatAnchorRow", () => {
  it("shows the title, the status, the opening and the reply activity", () => {
    const row = anchor();
    const screen = renderAnchor(row, callbacks());

    expect(screen.getByText("Typing indicators acting weird")).toBeTruthy();
    expect(screen.getByText(statusChipLabel(row.conversation.status))).toBeTruthy();
    expect(screen.getByText("They flicker on reconnect")).toBeTruthy();
    expect(screen.getByText(new RegExp(m.common_counts_replies({ count: 3 })))).toBeTruthy();
  });

  it("shows no status until the conversation is engaged", () => {
    const screen = renderAnchor(anchor({ phase: "discussing", engaged: false }), callbacks());

    expect(screen.getByText("Typing indicators acting weird")).toBeTruthy();
    expect(screen.queryByTestId("statusChip")).toBeNull();
  });

  it("says there are no replies yet", () => {
    const screen = renderAnchor(anchor({}, 0), callbacks());

    expect(screen.getByText(m.circle_chat_stream_anchor_no_replies())).toBeTruthy();
  });

  it("opens the conversation from the card and the status from its chip", () => {
    const handlers = callbacks();
    const row = anchor();
    const screen = renderAnchor(row, handlers);

    fireEvent.press(screen.getByTestId("chatAnchorCard"));
    fireEvent.press(screen.getByTestId("statusChip"));

    expect(handlers.onOpenConversation).toHaveBeenCalledWith(row);
    expect(handlers.onPressStatus).toHaveBeenCalledWith(
      row.conversation.status,
      row.conversation.conversationId,
    );
  });

  it("announces a machine-written title as written by Reintersect", () => {
    const screen = renderAnchor(anchor({ titleSource: "machine" }), callbacks());

    expect(
      screen.getByLabelText(`${m.circle_chat_machine_written()}: Typing indicators acting weird`),
    ).toBeTruthy();
  });
});
