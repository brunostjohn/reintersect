import type { LocalEdits, LocalMessage } from "./placement";
import { CORPUS, fakeStructure, scriptMessages } from "@reintersect/chat-structuring";
import { Array, Option } from "effect";
import { describe, expect, it } from "vitest";
import { streamLabel, streamRows, withMessageCards } from "$lib/components/circleChat/rows";
import { memberIdOf, PLAYGROUND_TEAM_SLUG } from "./chatRowFixtures";
import { NO_LOCAL_EDITS } from "./placement";
import { commentIdOf, project } from "./projection";

const [SCRIPT] = CORPUS;
const SEED = 7;
const CONTEXT = { viewerId: memberIdOf("theo"), teamSlug: PLAYGROUND_TEAM_SLUG };

const projectAt = (atMs: number, mistakes = true, local: LocalEdits = NO_LOCAL_EDITS) =>
  project({
    script: SCRIPT,
    events: fakeStructure(mistakes ? SCRIPT : { ...SCRIPT, mistakes: [] }, SEED),
    atMs,
    local,
    viewer: "theo",
  });

const sent = (id: string, atMs: number): LocalMessage => ({
  id,
  atMs,
  personId: "theo",
  text: `sent ${id}`,
  conversation: null,
  filing: "pending",
  replyToId: null,
});

const SENT_IDS = ["zulu", "alpha", "mike", "bravo", "yankee", "charlie"];

const streamOrder = (atMs: number, local: LocalEdits) =>
  Array.filterMap(projectAt(atMs, true, local).stream, (entry) =>
    Option.fromNullable(entry.message?.id),
  );

describe("project", () => {
  it("waits on Theo right after Kai's question about the sender name", () => {
    const invites = projectAt(50_000).cards.find(({ id }) => id === "post-invite-spam");

    expect(invites?.phase).toBe("waiting");
    expect(
      invites?.members.filter(({ waitingOn }) => waitingOn).map(({ memberId }) => memberId),
    ).toStrictEqual([memberIdOf("theo")]);
  });

  it("serves stream rows the mappers read as chat rows, labelled from the conversation's card", () => {
    const projection = projectAt(60_000);
    const rows = streamRows(projection.stream, CONTEXT);
    const kaiQuestion = rows.find(
      (row) => row.kind === "message" && row.messageId === commentIdOf(SCRIPT, "m21"),
    );
    const card = projection.cards.find(({ id }) => id === "post-invite-spam");
    const labelled =
      kaiQuestion?.kind === "message" && card !== undefined
        ? withMessageCards(kaiQuestion, { conversation: streamLabel(card, CONTEXT), related: null })
        : undefined;

    expect(rows.length).toBeGreaterThan(20);
    expect(kaiQuestion).toMatchObject({ kind: "message", conversation: null });
    expect(labelled).toMatchObject({ conversation: { conversationId: "post-invite-spam" } });
  });

  it("keeps the structurer's mistake until a person fixes it", () => {
    const m33 = commentIdOf(SCRIPT, "m33");

    expect(projectAt(125_000).predicted.get(m33)).toBe("team-price");
    expect(projectAt(125_000, false).predicted.get(m33)).toBe("invite-spam");
    expect(projectAt(125_000).gold.get(m33)).toBe("invite-spam");
  });

  it("files a corrected message where the person put it", () => {
    const corrected = streamRows(projectAt(140_000).stream, CONTEXT).find(
      (row) => row.kind === "message" && row.messageId === commentIdOf(SCRIPT, "m33"),
    );

    expect(corrected).toMatchObject({
      filing: { kind: "corrected", conversationId: "post-invite-spam" },
    });
  });

  it("keeps sends made at one paused clock time in the order they were sent", () => {
    const local = { ...NO_LOCAL_EDITS, sent: Array.map(SENT_IDS, (id) => sent(id, 60_000)) };

    expect(Array.filter(streamOrder(60_000, local), (id) => SENT_IDS.includes(id))).toStrictEqual(
      SENT_IDS,
    );
  });

  it("stamps a send after the scripted message it shares a moment with", () => {
    const shared = Option.getOrThrow(
      Array.findLast(scriptMessages(SCRIPT), (message) => message.atMs <= 60_000),
    );
    const order = streamOrder(shared.atMs, {
      ...NO_LOCAL_EDITS,
      sent: [sent("zulu", shared.atMs)],
    });

    expect(order.indexOf("zulu")).toBe(order.indexOf(commentIdOf(SCRIPT, shared.id)) + 1);
  });

  it("keeps a send made while playing between the scripted messages around it", () => {
    const local = { ...NO_LOCAL_EDITS, sent: [sent("alpha", 60_050), sent("zulu", 60_050)] };
    const order = streamOrder(120_000, local);

    expect(order.indexOf("zulu")).toBe(order.indexOf("alpha") + 1);
  });

  it("offers Theo the agreed nudge once the team price is agreed", () => {
    expect(projectAt(440_000).nudges.map(({ id }) => id)).toContain("post-team-price");
  });
});
