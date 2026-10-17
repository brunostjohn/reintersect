/// <reference types="jest" />

// biome-ignore-all lint/correctness/noUndeclaredVariables: the jest object is injected by the jest-expo runtime (typed via the reference above)

import type { ConversationCard } from "@/components/chat/model/cardTypes";
import type { PaneHeaderFullProps } from "./PaneHeaderFull";
import { m } from "@reintersect/copy/messages";
import { fireEvent, render } from "@testing-library/react-native";
import { conversationCard } from "@/components/chat/model/cardRows";
import {
  cardRow,
  type FixturePerson,
  memberIdOf,
  memberRow,
} from "@/components/chat/model/chatRowFixtures";
import { PaneHeaderFull } from "./PaneHeaderFull";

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
jest.mock("@reintersect/ui-react-native", () =>
  jest.requireActual("@/components/chat/rows/rowsJestMocks").uiMock(),
);
jest.mock("react-native-reanimated", () =>
  jest.requireActual("@/components/chat/rows/rowsJestMocks").reanimatedMock(),
);
jest.mock("@/components/circleChat/views/shared/SmartLine", () => ({ SmartLine: () => null }));
jest.mock("@/components/posts/postContext", () => ({ useOptionalPost: () => undefined }));
jest.mock("@/components/publicLinks/PublicLinkChip", () => ({ PublicLinkChip: () => null }));
jest.mock("./PaneDecisionRun", () => ({ PaneDecisionRun: () => null }));
jest.mock("./PaneDecisionJump", () => ({ PaneDecisionJump: () => null }));
jest.mock("./PanePeople", () => ({ PanePeople: () => null }));
jest.mock("./PaneSections", () => ({ PaneSections: () => null }));
jest.mock("./PaneStatusHistory", () => ({ PaneStatusHistory: () => null }));
jest.mock("./PaneStatusSlot", () => ({ PaneStatusSlot: () => null }));
jest.mock("./usePaneSectionCounts", () => ({ usePaneSectionsSettled: () => true }));

const ADA: FixturePerson = { id: "ada", name: "Ada Okafor", kind: "member" };
const AT = Date.parse("2026-10-05T09:00:00.000Z");
const TITLE = "Rotate the Stripe webhook secret";

const card = (): ConversationCard =>
  conversationCard(
    cardRow({
      conversation: "webhook-secret",
      title: TITLE,
      titleSource: "machine",
      phase: "discussing",
      phaseSource: "machine",
      phaseChangedAt: AT,
      createdAt: AT,
      lastMessageAt: AT,
      whereStands: null,
      starter: ADA,
      members: [
        {
          memberId: memberIdOf(ADA.id),
          participant: true,
          waitingOn: false,
          member: memberRow(ADA),
        },
      ],
      statusChanges: [],
      commentCount: 2,
      agreed: null,
      decided: false,
    }),
    { viewerId: memberIdOf(ADA.id), teamSlug: "platform" },
  );

const props = (overrides: Partial<PaneHeaderFullProps> = {}): PaneHeaderFullProps => ({
  card: card(),
  history: [],
  agreement: null,
  decision: null,
  decisionJump: null,
  publicSource: undefined,
  teamSlug: "platform",
  writable: true,
  onJump: jest.fn(),
  onWhy: jest.fn(),
  onRename: jest.fn(),
  ...overrides,
});

describe("conversation heading rename", () => {
  it.each(["machine", "person"] as const)("opens rename from a %s title", (titleSource) => {
    const options = props({ card: { ...card(), titleSource } });
    const screen = render(<PaneHeaderFull {...options} />);
    const title = screen.getByTestId("paneTitleRename");

    expect(title.props.accessibilityHint).toBe(m.common_actions_rename());
    fireEvent.press(title);
    expect(options.onRename).toHaveBeenCalledTimes(1);
  });

  it("keeps a read-only title as plain text", () => {
    const screen = render(<PaneHeaderFull {...props({ writable: false })} />);

    expect(screen.queryByTestId("paneTitleRename")).toBeNull();
    expect(screen.getByText(TITLE)).toBeTruthy();
  });

  it("offers no rename without a handler", () => {
    const screen = render(<PaneHeaderFull {...props({ onRename: undefined })} />);

    expect(screen.queryByTestId("paneTitleRename")).toBeNull();
    expect(screen.getByText(TITLE)).toBeTruthy();
  });
});
