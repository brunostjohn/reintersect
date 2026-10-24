import type { CircleChatPaneEventRow } from "@reintersect/zero";
import type { ChatAuthor, ChatMessageRow } from "$lib/components/circleChat/types";
import { describe, expect, it } from "vitest";
import { PANE_ROW_PX, paneRowEstimates } from "./paneRowEstimate";

const AT = new Date(2026, 9, 9, 10, 0).getTime();
const MINUTE = 60_000;

const author = (id: string): ChatAuthor => ({
  actorId: id,
  name: id,
  shortName: id,
  isViewer: false,
  identity: {
    kind: "member",
    id,
    name: id,
    subtitle: null,
    avatarId: id,
    user: null,
    href: `/people/${id}`,
  },
});

interface StoryMessage {
  readonly id: string;
  readonly by: string;
  readonly minutes: number;
  readonly text?: string;
}

const event = ({ id, minutes }: StoryMessage) =>
  ({
    id,
    replyId: id,
    kind: "reply",
    decisionId: null,
    reply: { id, createdAt: AT + minutes * MINUTE },
  }) as unknown as CircleChatPaneEventRow;

const message = ({ id, by, minutes, text = "short" }: StoryMessage): ChatMessageRow => ({
  kind: "message",
  entryId: `entry-${id}`,
  messageId: id,
  createdAt: AT + minutes * MINUTE,
  updatedAt: AT + minutes * MINUTE,
  editedAt: null,
  author: author(by),
  content: null,
  sourceContent: { type: "doc", content: [] },
  plainText: text,
  isGif: false,
  replyTo: null,
  attachments: [],
  reactions: [],
  filing: { kind: "smallTalk" },
  conversation: null,
  proactive: null,
  hint: null,
  run: null,
});

interface EstimateOptions {
  readonly listWidth?: number;
  readonly hasExtras?: (key: string) => boolean;
}

const estimatesFor = (
  specs: ReadonlyArray<StoryMessage>,
  { listWidth = 476, hasExtras }: EstimateOptions = {},
) => {
  const rows = new Map(specs.map((spec) => [spec.id, message(spec)]));

  return paneRowEstimates({
    events: specs.map(event),
    messageOf: (row) => rows.get(row.id) ?? null,
    keyOf: (row) => row.id,
    history: [],
    opening: null,
    provenStart: false,
    provenEnd: false,
    listWidth,
    hasExtras,
  });
};

describe("paneRowEstimates", () => {
  it("prices a new author, a grouped follow-up and a wrapped message", () => {
    const estimates = estimatesFor([
      { id: "a", by: "ada", minutes: 0 },
      { id: "b", by: "theo", minutes: 1 },
      { id: "c", by: "theo", minutes: 2 },
      { id: "d", by: "ada", minutes: 3, text: "x".repeat(100) },
    ]);

    expect(estimates.get("b")).toBe(PANE_ROW_PX.message);
    expect(estimates.get("c")).toBe(PANE_ROW_PX.grouped);
    expect(estimates.get("d")).toBe(PANE_ROW_PX.message + PANE_ROW_PX.line);
  });

  it("adds one line for a message that carries a promise chip or a reminder", () => {
    const specs = [
      { id: "a", by: "ada", minutes: 0 },
      { id: "b", by: "theo", minutes: 1 },
      { id: "c", by: "theo", minutes: 2 },
    ];
    const estimates = estimatesFor(specs, { hasExtras: (key) => key === "c" });

    expect(estimates.get("b")).toBe(PANE_ROW_PX.message);
    expect(estimates.get("c")).toBe(PANE_ROW_PX.grouped + PANE_ROW_PX.extras);
    expect(estimatesFor(specs).get("c")).toBe(PANE_ROW_PX.grouped);
  });

  it("prices the invocation line above an app answer like a reply line", () => {
    const asked = { id: "a", by: "ada", minutes: 0 };
    const answer = { id: "b", by: "deploys", minutes: 1 };
    const rows = new Map([
      [asked.id, message(asked)],
      [
        answer.id,
        {
          ...message(answer),
          invocation: {
            invocationId: "invocation-b",
            kind: "Command" as const,
            name: "deploy",
            installId: "install-deploys",
            optionsSummary: "api · prod",
            invoker: message(asked).author,
            targetMessageId: null,
          },
        },
      ],
    ]);
    const estimates = paneRowEstimates({
      events: [asked, answer].map(event),
      messageOf: (row) => rows.get(row.id) ?? null,
      keyOf: (row) => row.id,
      history: [],
      opening: null,
      provenStart: false,
      provenEnd: false,
      listWidth: 476,
    });

    expect(estimates.get("b")).toBe(PANE_ROW_PX.message + PANE_ROW_PX.replyLine);
  });

  it("leaves a message carrying a quiet hint to measurement", () => {
    const plain = { id: "a", by: "ada", minutes: 0 };
    const hinted = { id: "b", by: "theo", minutes: 1 };
    const rows = new Map([
      [plain.id, message(plain)],
      [
        hinted.id,
        {
          ...message(hinted),
          hint: { id: "hint-b", answer: "Four.", citations: [], messages: new Map() },
        },
      ],
    ]);
    const estimates = paneRowEstimates({
      events: [plain, hinted].map(event),
      messageOf: (row) => rows.get(row.id) ?? null,
      keyOf: (row) => row.id,
      history: [],
      opening: null,
      provenStart: false,
      provenEnd: false,
      listWidth: 476,
    });

    expect(estimates.has("a")).toBe(true);
    expect(estimates.has("b")).toBe(false);
  });

  it("leaves non-message rows to the item size", () => {
    const estimates = paneRowEstimates({
      events: [
        { ...event({ id: "a", by: "ada", minutes: 0 }), kind: "callTopic", reply: undefined },
      ] as unknown as ReadonlyArray<CircleChatPaneEventRow>,
      messageOf: () => null,
      keyOf: (row) => row.id,
      history: [],
      opening: null,
      provenStart: false,
      provenEnd: false,
      listWidth: 476,
    });

    expect(estimates.size).toBe(0);
  });
});
