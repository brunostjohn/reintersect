/// <reference types="jest" />

// biome-ignore-all lint/correctness/noUndeclaredVariables: the jest object is injected by the jest-expo runtime (typed via the reference above)

import type {
  CircleChatConversationRow,
  CircleChatPaneEventRow,
  CircleChatStatusRow,
} from "@reintersect/zero";
import type { ConversationLabel } from "@/components/chat/model/types";
import type { MergeEventSource, PickerSource, StatusSource } from "./correctionOptions";
import {
  mergedRootMessageIds,
  messageCorrectionTarget,
  pickerConversations,
  statusMenuGroups,
  statusMenuValue,
} from "./correctionOptions";

jest.mock("@reintersect/effect/schema", () =>
  jest.requireActual("../../chat/model/jestMocks").effectSchemaMock(),
);
jest.mock("@reintersect/tiptap/isomorphic", () =>
  jest.requireActual("../../chat/model/jestMocks").tiptapIsomorphicMock(),
);
jest.mock("@reintersect/tiptap/isomorphic/validators", () =>
  jest.requireActual("../../chat/model/jestMocks").tiptapValidatorsMock(),
);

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

const label = (conversationId: string, title: string) =>
  ({ conversationId, title }) as ConversationLabel;

const AGREED = label("post-agreed", "Team price");

describe("correction sources", () => {
  it("accepts the conversations and statuses query rows", () => {
    const accepts = (
      conversation: CircleChatConversationRow,
      circleStatus: CircleChatStatusRow,
      event: CircleChatPaneEventRow,
    ) => {
      const sources: [PickerSource, StatusSource, MergeEventSource] = [
        conversation,
        circleStatus,
        event,
      ];

      return sources;
    };

    expect(accepts).toBeInstanceOf(Function);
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
    for (const kind of ["explicit", "corrected"] as const) {
      expect(
        messageCorrectionTarget({
          filing: { kind, conversationId: AGREED.conversationId },
          conversation: AGREED,
        }),
      ).toEqual({
        kind: "filed",
        conversation: { postId: AGREED.conversationId, title: AGREED.title },
      });
    }

    expect(
      messageCorrectionTarget({
        filing: { kind: "filed", conversationId: AGREED.conversationId, provisional: true },
        conversation: AGREED,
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
        conversation: label("post-waiting", "Launch plan"),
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
    expect(statusMenuValue({ phase: "agreed", engaged: true, circleStatusId: null })).toBe(
      "agreed",
    );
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
