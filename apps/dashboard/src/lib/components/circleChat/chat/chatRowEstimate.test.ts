import type {
  ChatAnchorRow,
  ChatAuthor,
  ChatMessageRow,
  ChatSystemRow,
} from "$lib/components/circleChat/types";
import type { ReactionGroup } from "$lib/components/reactions/reactionActors";
import { Option } from "effect";
import { describe, expect, it } from "vitest";
import { LABELS } from "$lib/components/circleChat/primitives/primitiveStoryFixtures";
import { estimateBlockFallback, estimateBlockTree } from "./blockTreeEstimate";
import { CHAT_ROW_PX, chatRowEstimates, estimateChatRow } from "./chatRowEstimate";

const NOON = new Date(2026, 9, 9, 12, 0).getTime();
const MINUTE = 60_000;
const DAY = 86_400_000;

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

interface MessageOptions {
  readonly id: string;
  readonly by: string;
  readonly at: number;
  readonly replyTo?: boolean;
  readonly reactions?: boolean;
  readonly attachments?: boolean;
}

const message = ({
  id,
  by,
  at,
  replyTo = false,
  reactions = false,
  attachments = false,
}: MessageOptions): ChatMessageRow => ({
  kind: "message",
  entryId: `entry-${id}`,
  messageId: id,
  createdAt: at,
  updatedAt: at,
  editedAt: null,
  author: author(by),
  content: null,
  sourceContent: { type: "doc", content: [] },
  plainText: id,
  isGif: false,
  replyTo: replyTo ? { kind: "unavailable", messageId: "gone" } : null,
  attachments: attachments
    ? [{ kind: "file", view: null } as unknown as ChatMessageRow["attachments"][number]]
    : [],
  reactions: reactions ? [{ emoji: "👍", actors: [] } as unknown as ReactionGroup] : [],
  filing: { kind: "smallTalk" },
  conversation: null,
  proactive: null,
  hint: null,
  run: null,
});

describe("estimateChatRow", () => {
  it("prices a new author's single-line message and a follow-up in the same group", () => {
    const before = message({ id: "z", by: "theo", at: NOON - MINUTE });
    const first = message({ id: "a", by: "ada", at: NOON });
    const second = message({ id: "b", by: "ada", at: NOON + MINUTE });

    expect(
      estimateChatRow({
        row: first,
        previous: before,
        mark: "none",
        structure: "inline",
        firstUnread: false,
      }),
    ).toBe(CHAT_ROW_PX.message);
    expect(
      estimateChatRow({
        row: second,
        previous: first,
        mark: "none",
        structure: "inline",
        firstUnread: false,
      }),
    ).toBe(CHAT_ROW_PX.grouped);
  });

  it("adds the reply line, reactions, a day divider and the unread divider", () => {
    const yesterday = message({ id: "a", by: "ada", at: NOON - DAY });
    const row = message({ id: "b", by: "theo", at: NOON, replyTo: true, reactions: true });

    expect(
      estimateChatRow({
        row,
        previous: yesterday,
        mark: "none",
        structure: "inline",
        firstUnread: true,
      }),
    ).toBe(
      CHAT_ROW_PX.message + CHAT_ROW_PX.replyLine + CHAT_ROW_PX.reactions + 2 * CHAT_ROW_PX.divider,
    );
  });

  it("prices the invocation line above an app answer like a reply line, once", () => {
    const asked = message({ id: "a", by: "deploys", at: NOON });
    const invocation = {
      invocationId: "invocation-b",
      kind: "Command",
      name: "deploy",
      installId: "install-deploys",
      optionsSummary: "api · prod",
      invoker: author("ada"),
      targetMessageId: null,
    } as const;
    const answer: ChatMessageRow = {
      ...message({ id: "b", by: "deploys", at: NOON + MINUTE }),
      invocation,
    };
    const answerReplying: ChatMessageRow = {
      ...message({ id: "c", by: "deploys", at: NOON + MINUTE, replyTo: true }),
      invocation,
    };
    const estimate = (row: ChatMessageRow) =>
      estimateChatRow({
        row,
        previous: asked,
        mark: "none",
        structure: "inline",
        firstUnread: false,
      });

    expect(estimate(answer)).toBe(CHAT_ROW_PX.message + CHAT_ROW_PX.replyLine);
    expect(estimate(answerReplying)).toBe(CHAT_ROW_PX.message + CHAT_ROW_PX.replyLine);
  });

  it("leaves rows with variable-height content to the list's item size", () => {
    const row = message({ id: "a", by: "ada", at: NOON, attachments: true });

    expect(
      estimateChatRow({
        row,
        previous: null,
        mark: "none",
        structure: "inline",
        firstUnread: false,
      }),
    ).toBeNull();
    expect(
      estimateChatRow({
        row: message({ id: "b", by: "ada", at: NOON }),
        previous: null,
        mark: "label",
        structure: "labels",
        firstUnread: false,
      }),
    ).toBeNull();
  });

  it("leaves a message carrying a quiet hint to measurement", () => {
    const row = {
      ...message({ id: "a", by: "ada", at: NOON }),
      hint: { id: "hint-a", answer: "Four hours.", citations: [], messages: new Map() },
    };

    expect(
      estimateChatRow({
        row,
        previous: null,
        mark: "none",
        structure: "inline",
        firstUnread: false,
      }),
    ).toBeNull();
  });
});

describe("promise chips, reminders and moved rows", () => {
  const options = {
    previous: null,
    mark: "none",
    structure: "inline",
    firstUnread: false,
  } as const;

  it("adds one line for a message that carries a chip or a reminder", () => {
    const row = message({ id: "a", by: "ada", at: NOON, reactions: true });

    expect(estimateChatRow({ ...options, row, extras: true })).toBe(
      CHAT_ROW_PX.grouped + CHAT_ROW_PX.reactions + CHAT_ROW_PX.extras,
    );
    expect(estimateChatRow({ ...options, row })).toBe(CHAT_ROW_PX.grouped + CHAT_ROW_PX.reactions);
  });

  it("prices a moved message's day from when it was said", () => {
    const before = message({ id: "a", by: "ada", at: NOON });
    const moved: ChatMessageRow = {
      ...message({ id: "b", by: "ada", at: NOON + 1 }),
      saidAt: NOON - 2 * DAY,
    };

    expect(estimateChatRow({ ...options, row: moved, previous: before })).toBe(
      CHAT_ROW_PX.message + CHAT_ROW_PX.divider,
    );
  });

  it("prices the move link row and leaves the request card to the list", () => {
    const system = (event: ChatSystemRow["event"]): ChatSystemRow => ({
      kind: "system",
      entryId: "s1",
      messageId: "s1",
      createdAt: NOON,
      author: author("ada"),
      event,
      conversation: null,
    });

    expect(
      estimateChatRow({
        ...options,
        row: system({
          kind: "moveLink",
          moveRequestId: "move-1",
          teamId: "team-1",
          postId: "post-1",
          messageCount: 3,
        }),
      }),
    ).toBe(CHAT_ROW_PX.moveLink);
    expect(
      estimateChatRow({
        ...options,
        row: system({
          kind: "moveRequest",
          moveRequestId: "move-1",
          teamId: "team-1",
          messageCount: 3,
          counterpart: author("kai"),
        }),
      }),
    ).toBeNull();
  });

  it("adds the reactions line to a conversation anchor that has reactions", () => {
    const anchor = (reactions: ReadonlyArray<ReactionGroup>): ChatAnchorRow => ({
      kind: "anchor",
      entryId: "anchor-1",
      createdAt: NOON,
      author: author("github"),
      conversation: LABELS.discussing,
      opening: null,
      openingText: "",
      replyCount: 0,
      repliers: [],
      lastReplyAt: null,
      reactions,
    });

    expect(estimateChatRow({ ...options, row: anchor([]) })).toBe(CHAT_ROW_PX.anchor);
    expect(
      estimateChatRow({
        ...options,
        row: anchor([{ emoji: "👀", actors: [] } as unknown as ReactionGroup]),
      }),
    ).toBe(CHAT_ROW_PX.anchor + CHAT_ROW_PX.reactions);
  });
});

describe("chatRowEstimates", () => {
  it("asks the list which rows carry a chip or a reminder", () => {
    const rows = [
      message({ id: "a", by: "ada", at: NOON }),
      message({ id: "b", by: "ada", at: NOON + MINUTE }),
    ];

    const estimates = chatRowEstimates({
      entries: rows,
      viewOf: (row) => row,
      keyOf: (row) => row.messageId,
      marks: new Map(),
      structure: "inline",
      firstUnreadKey: null,
      provenStart: false,
      hasExtras: (key) => key === "b",
    });

    expect([...estimates]).toEqual([
      ["a", CHAT_ROW_PX.grouped],
      ["b", CHAT_ROW_PX.grouped + CHAT_ROW_PX.extras],
    ]);
  });

  it("keys estimates by row and treats an unproven run start as a hidden neighbour", () => {
    const rows = [
      message({ id: "a", by: "ada", at: NOON }),
      message({ id: "b", by: "ada", at: NOON + MINUTE }),
      message({ id: "c", by: "theo", at: NOON + 2 * MINUTE, attachments: true }),
    ];

    const estimates = chatRowEstimates({
      entries: rows,
      viewOf: (row) => row,
      keyOf: (row) => row.messageId,
      marks: new Map(),
      structure: "inline",
      firstUnreadKey: null,
      provenStart: false,
    });

    expect([...estimates]).toEqual([
      ["a", CHAT_ROW_PX.grouped],
      ["b", CHAT_ROW_PX.grouped],
    ]);
  });
});

describe("messages holding an integration block", () => {
  const TREE = {
    type: "uiBlock",
    attrs: { catalog: 1, summary: "Deploy web" },
    content: [
      {
        type: "uiHeader",
        content: [{ type: "uiHeaderTitle", content: [{ type: "text", text: "Deploy web" }] }],
      },
      { type: "uiText", content: [{ type: "text", text: "Canary is healthy." }] },
    ],
  };
  const blockNode = {
    type: "integrationBlock",
    attrs: {
      blockId: "block-1",
      appId: "app-1",
      blockType: "deploy",
      title: "Deploy web",
      summary: "Canary is healthy and waiting to be promoted.",
    },
  };
  const hostedBlock = {
    id: "block-1",
    revision: 0,
    final: false,
    tree: TREE,
    summary: "Deploy web",
    reopenable: false,
    teamId: "team-1",
    createdByMemberId: null,
    staleAfter: null,
    updatedAt: NOON,
    audienceSlots: [],
    viewerValues: [],
    tallies: [],
  };
  const holding = (
    content: ChatMessageRow["content"],
    integrationBlocks?: ChatMessageRow["integrationBlocks"],
  ): ChatMessageRow => ({
    ...message({ id: "b", by: "deploys", at: NOON }),
    content,
    ...(integrationBlocks === undefined ? {} : { integrationBlocks }),
  });
  const estimate = (row: ChatMessageRow) =>
    estimateChatRow({
      row,
      previous: message({ id: "a", by: "ada", at: NOON - MINUTE }),
      mark: "none",
      structure: "inline",
      firstUnread: false,
    });

  it("prices a preloaded block from its tree, not as a one-line message", () => {
    const row = holding(
      { type: "doc", content: [blockNode] },
      { blocks: [hostedBlock], mirrors: [] },
    );
    const height = Option.getOrThrow(estimateBlockTree(TREE));

    expect(estimate(row)).toBe(CHAT_ROW_PX.message - CHAT_ROW_PX.textLine + height);
    expect(height).toBeGreaterThan(CHAT_ROW_PX.message * 2);
  });

  it("keeps the text line when the block sits under a sentence", () => {
    const row = holding(
      {
        type: "doc",
        content: [{ type: "paragraph", content: [{ type: "text", text: "Shipping" }] }, blockNode],
      },
      { blocks: [hostedBlock], mirrors: [] },
    );

    expect(estimate(row)).toBe(CHAT_ROW_PX.message + Option.getOrThrow(estimateBlockTree(TREE)));
  });

  it("prices a block whose row has not loaded at its title-and-summary stand-in", () => {
    const row = holding({ type: "doc", content: [blockNode] });

    expect(estimate(row)).toBe(
      CHAT_ROW_PX.message -
        CHAT_ROW_PX.textLine +
        estimateBlockFallback(blockNode.attrs.title, blockNode.attrs.summary),
    );
  });
});
