/// <reference types="jest" />

import type { ReactNode } from "react";
import type { ReactionActorsSheetProps } from "@/components/reactions/ReactionActorsSheet";
import type { ReactionChipProps } from "@/components/reactions/ReactionChip";
import { act, render } from "@testing-library/react-native";
import { createMenuTouchClaims, MenuTouchClaimContext } from "@/components/menus/menuTouchClaim";
import { ReactionList } from "./ReactionList";

const mockChips: Array<Pick<ReactionChipProps, "emoji" | "onLongPress">> = [];
const mockSheet: { props: ReactionActorsSheetProps | undefined } = { props: undefined };

jest.mock("@/components/reactions/ReactionChip", () => ({
  ReactionChip: (props: Pick<ReactionChipProps, "emoji" | "onLongPress">) => {
    mockChips.push(props);
    return null;
  },
}));
jest.mock("@/components/reactions/ReactionActorsSheet", () => ({
  ReactionActorsSheet: (props: ReactionActorsSheetProps) => {
    mockSheet.props = props;
    return null;
  },
}));
jest.mock("@reintersect/effect/schema", () => ({ CIRCLE_AGENT_ACTOR_ID: "reintersect" }));
jest.mock("@/components/connect/circleConnectionContext", () => ({
  useCircleWritable: () => true,
}));
jest.mock("@/components/native/Icon", () => ({ Icon: () => null }));
jest.mock("@reintersect/ui-react-native", () => ({
  cn: (...classes: ReadonlyArray<string | false | undefined>) => classes.filter(Boolean).join(" "),
}));
jest.mock("lucide-react-native", () => ({ SmilePlus: () => null }));
jest.mock("@/lib/haptics", () => ({ haptics: { select: jest.fn() } }));

const REACTIONS = [
  { emoji: "👀", actor: { id: "actor-1", memberId: "member-1" } },
  { emoji: "🎉", actor: { id: "actor-2", memberId: "member-2" } },
];

const list = (
  <ReactionList
    reactions={REACTIONS}
    actorOf={({ actor }) => ({ ...actor, anchorKeys: [], hasWholeReaction: true })}
    myMemberId="member-1"
    onToggle={jest.fn()}
    onAdd={jest.fn()}
  />
);

const insideTrigger = (children: ReactNode) => (
  <MenuTouchClaimContext.Provider
    value={createMenuTouchClaims({ parent: null, onClaimedChange: jest.fn() })}
  >
    {children}
  </MenuTouchClaimContext.Provider>
);

const latestChip = (emoji: string) => mockChips.filter((chip) => chip.emoji === emoji).at(-1);

beforeEach(() => {
  mockChips.length = 0;
  mockSheet.props = undefined;
});

it("shows who reacted on a long-press outside a context menu", () => {
  render(list);

  expect(latestChip("👀")?.onLongPress).toBeDefined();
});

it("keeps the long-press inside a context menu, where the chip claims its touch", () => {
  render(insideTrigger(list));

  expect(latestChip("👀")?.onLongPress).toBeDefined();
});

it("opens the sheet on every group with the held chip selected", () => {
  render(list);

  act(() => latestChip("🎉")?.onLongPress?.());

  expect(mockSheet.props?.open).toBe(true);
  expect(mockSheet.props?.emoji).toBe("🎉");
  expect(mockSheet.props?.groups.map(({ emoji }) => emoji)).toEqual(["👀", "🎉"]);
});
