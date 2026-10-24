/// <reference types="jest" />
// biome-ignore-all lint/correctness/noUndeclaredVariables: Jest provides its globals in this test environment.

import type { StatusHistoryItem } from "@/components/chat/model/cardTypes";
import type { ChatMessageRow, ConversationPhase } from "@/components/chat/model/types";
import { deterministicUlid } from "@reintersect/database/ulid";
import { paneRowLayout } from "./paneRowLayout";

const AT = new Date(2026, 9, 9, 10, 0).getTime();
const MINUTE = 60_000;
const DAY = 86_400_000;

interface PaneEventFixture {
  readonly id: string;
  readonly kind: string;
  readonly replyId: string | null;
  readonly sortPath: string;
  readonly decisionId?: string | null;
  readonly reply?: { readonly createdAt: number; readonly authorId: string };
}

const reply = (name: string, minutes: number, authorId = "ada"): PaneEventFixture => ({
  id: deterministicUlid(AT + minutes * MINUTE, name),
  kind: "reply",
  replyId: name,
  sortPath: name,
  reply: { createdAt: AT + minutes * MINUTE, authorId },
});

const messageOf = (event: PaneEventFixture): ChatMessageRow | null =>
  event.reply === undefined || event.replyId === null
    ? null
    : {
        kind: "message",
        entryId: `entry-${event.replyId}`,
        messageId: event.replyId,
        createdAt: event.reply.createdAt,
        updatedAt: event.reply.createdAt,
        editedAt: null,
        author: {
          actorId: event.reply.authorId,
          name: event.reply.authorId,
          shortName: event.reply.authorId,
          isViewer: false,
          identity: {
            kind: "member",
            id: event.reply.authorId,
            name: event.reply.authorId,
            subtitle: null,
            avatarId: event.reply.authorId,
            user: null,
            href: `/people/${event.reply.authorId}`,
          },
        },
        content: null,
        sourceContent: { type: "doc", content: [] },
        plainText: event.replyId,
        isGif: false,
        replyTo: null,
        attachments: [],
        reactions: [],
        filing: { kind: "smallTalk" },
        conversation: null,
        proactive: null,
        hint: null,
        run: null,
      };

const change = (id: string, minutes: number, phase: ConversationPhase): StatusHistoryItem => ({
  id,
  previousPhase: "discussing",
  status: {
    phase,
    engaged: true,
    circleStatusId: null,
    label: null,
    icon: null,
    waitingOn: [],
    waitingOnRoom: false,
    setBy: { kind: "machine", cause: null },
    why: null,
    changedAt: AT + minutes * MINUTE,
  },
});

const layout = (
  event: PaneEventFixture,
  previous: PaneEventFixture | null | undefined,
  history: ReadonlyArray<StatusHistoryItem> = [],
  opening: { readonly createdAt: number } | null = null,
) => paneRowLayout({ event, previous, next: null, history, opening, messageOf });

describe("paneRowLayout", () => {
  it("opens the timeline with the opening, a day line and no grouping at the proven start", () => {
    const opening = { createdAt: AT - MINUTE };
    const first = layout(reply("r1", 0), undefined, [], opening);

    expect(first.first).toBe(true);
    expect(first.head).toBe(opening);
    expect(first.startsDay).toBe(false);
    expect(first.grouped).toBe(false);
  });

  it("starts a day at the proven start when there's no opening", () => {
    const first = layout(reply("r1", 0), undefined);

    expect(first.head).toBeNull();
    expect(first.startsDay).toBe(true);
  });

  it("groups a quick follow-up from the same person", () => {
    expect(layout(reply("r2", 1), reply("r1", 0)).grouped).toBe(true);
    expect(layout(reply("r2", 1, "kai"), reply("r1", 0)).grouped).toBe(false);
  });

  it("never groups across a status change or a new day", () => {
    expect(layout(reply("r2", 2), reply("r1", 0), [change("waiting", 1, "waiting")]).grouped).toBe(
      false,
    );
    expect(layout(reply("r2", 24 * 60), reply("r1", 0)).startsDay).toBe(true);
    expect(layout(reply("r2", DAY / MINUTE), reply("r1", 0)).grouped).toBe(false);
  });

  it("holds back changes and day lines until the earlier neighbour is loaded", () => {
    const pending = layout(reply("r2", 2), null, [change("waiting", 1, "waiting")]);

    expect(pending.before).toEqual([]);
    expect(pending.startsDay).toBe(false);
    expect(pending.first).toBe(false);
  });

  it("only maps messages to chat rows", () => {
    const activity = {
      id: deterministicUlid(AT, "call"),
      kind: "callEnded",
      replyId: null,
      sortPath: "c",
    };

    expect(layout(activity, reply("r1", 0)).message).toBeNull();
    expect(layout(activity, reply("r1", 0)).view).toBe("activity");
  });
});
