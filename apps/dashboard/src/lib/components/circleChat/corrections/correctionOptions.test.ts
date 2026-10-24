import type {
  CircleChatConversationRow,
  CircleChatPaneEventRow,
  CircleChatStatusRow,
} from "@reintersect/zero";
import type { MergeEventSource, PickerSource, StatusSource } from "./correctionOptions";
import { describe, expect, expectTypeOf, it } from "vitest";
import { LABELS, STATUSES } from "$lib/components/circleChat/primitives/primitiveStoryFixtures";
import {
  mergedRootMessageIds,
  messageCorrectionTarget,
  pickerConversations,
  statusMenuGroups,
  statusMenuValue,
} from "./correctionOptions";

const status = (id: string, phase: StatusSource["phase"], position: number): StatusSource => ({
  id,
  phase,
  label: id,
  icon: null,
  state: "active",
  position,
});

const picker = (id: string, titleText: string): PickerSource => ({
  id,
  titleText,
  titleSource: "machine",
  phase: "discussing",
  engaged: true,
});

describe("correction sources", () => {
  it("accepts the conversations and statuses query rows", () => {
    expectTypeOf<CircleChatConversationRow>().toMatchTypeOf<PickerSource>();
    expectTypeOf<CircleChatStatusRow>().toMatchTypeOf<StatusSource>();
    expectTypeOf<CircleChatPaneEventRow>().toMatchTypeOf<MergeEventSource>();
  });
});

describe("mergedRootMessageIds", () => {
  it("keeps the root messages a merge moves and skips thread replies and other events", () => {
    const events: ReadonlyArray<MergeEventSource> = [
      { kind: "reply", reply: { id: "root-a", repliesToId: null } },
      { kind: "reply", reply: { id: "thread-reply", repliesToId: "root-a" } },
      { kind: "callTopic", reply: undefined },
      { kind: "reply", reply: { id: "root-b", repliesToId: null } },
    ];

    expect(mergedRootMessageIds(events)).toEqual(["root-a", "root-b"]);
  });
});

describe("messageCorrectionTarget", () => {
  it("offers the filed conversation for machine, explicit and corrected filings", () => {
    const conversation = LABELS.agreed;

    for (const kind of ["explicit", "corrected"] as const) {
      expect(
        messageCorrectionTarget({
          filing: { kind, conversationId: conversation.conversationId },
          conversation,
        }),
      ).toEqual({
        kind: "filed",
        conversation: { postId: conversation.conversationId, title: conversation.title },
      });
    }

    expect(
      messageCorrectionTarget({
        filing: { kind: "filed", conversationId: conversation.conversationId, provisional: true },
        conversation,
      }).kind,
    ).toBe("filed");
  });

  it("treats small talk, pending and unfiled messages as unfiled", () => {
    for (const kind of ["smallTalk", "pending", "unfiled"] as const) {
      expect(messageCorrectionTarget({ filing: { kind }, conversation: null })).toEqual({
        kind: "unfiled",
      });
    }
  });

  it("falls back to an untitled conversation when the card has not loaded", () => {
    expect(
      messageCorrectionTarget({
        filing: { kind: "explicit", conversationId: "post-missing" },
        conversation: LABELS.waiting,
      }),
    ).toEqual({
      kind: "filed",
      conversation: { postId: "post-missing", title: "Untitled conversation" },
    });
  });
});

describe("pickerConversations", () => {
  it("drops excluded conversations and names untitled ones", () => {
    expect(
      pickerConversations([picker("post-a", "Team price"), picker("post-b", "")], ["post-a"]),
    ).toEqual([
      { postId: "post-b", title: "Untitled conversation", phase: "discussing", machineTitle: true },
    ]);
  });

  it("leaves the phase out for a conversation that isn't engaged yet", () => {
    const [option] = pickerConversations(
      [{ ...picker("post-c", "TestFlight build 214"), engaged: false }],
      [],
    );

    expect(option?.phase).toBeNull();
  });
});

describe("statusMenuGroups", () => {
  const statuses = [
    status("shipping", "doing", 2),
    status("review", "doing", 1),
    { ...status("blocked", "waiting", 3), state: "proposed" as const },
  ];

  it("lists every loop phase with its active circle statuses in order", () => {
    const groups = statusMenuGroups({ statuses, hasDecision: true });

    expect(groups.map(({ phase }) => phase)).toEqual([
      "discussing",
      "waiting",
      "agreed",
      "decided",
      "doing",
      "done",
      "quiet",
    ]);
    expect(groups.find(({ phase }) => phase === "doing")?.options.map(({ key }) => key)).toEqual([
      "doing",
      "review",
      "shipping",
    ]);
    expect(groups.find(({ phase }) => phase === "waiting")?.options).toHaveLength(1);
  });

  it("carries each circle status's own icon and leaves the phases to their glyphs", () => {
    const groups = statusMenuGroups({
      statuses: [{ ...status("review", "doing", 1), icon: "eye" }, status("shipping", "doing", 2)],
      hasDecision: false,
    });

    expect(
      groups.find(({ phase }) => phase === "doing")?.options.map(({ key, icon }) => [key, icon]),
    ).toEqual([
      ["doing", null],
      ["review", "eye"],
      ["shipping", null],
    ]);
  });

  it("offers Decided only when a Decision exists", () => {
    expect(
      statusMenuGroups({ statuses: [], hasDecision: false }).some(
        ({ phase }) => phase === "decided",
      ),
    ).toBe(false);
  });
});

describe("statusMenuValue", () => {
  it("selects the circle status when there is one, else the phase", () => {
    expect(statusMenuValue(STATUSES.agreed)).toBe("agreed");
    expect(statusMenuValue({ phase: "doing", engaged: true, circleStatusId: "review" })).toBe(
      "review",
    );
  });

  it("selects nothing until the conversation is engaged, so choosing Discussing engages it", () => {
    expect(
      statusMenuValue({ phase: "discussing", engaged: false, circleStatusId: null }),
    ).toBeUndefined();
    expect(statusMenuValue({ phase: "discussing", engaged: true, circleStatusId: null })).toBe(
      "discussing",
    );
  });
});
