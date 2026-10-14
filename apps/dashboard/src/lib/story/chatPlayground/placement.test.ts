import type { FakeStreamRow, FixturePerson } from "./chatRowFixtures";
import type { LocalMessage } from "./placement";
import { describe, expect, it } from "vitest";
import { entryIdOf, messageEntry, messageSource, postIdOf } from "./chatRowFixtures";
import { NO_LOCAL_EDITS, placeLocalMessages } from "./placement";

const KAI: FixturePerson = { id: "kai", name: "Kai", kind: "member" };
const AT = Date.parse("2026-10-05T09:00:00.000Z");

interface EntryOptions {
  readonly id: string;
  readonly atMs: number;
  readonly conversation: string | null;
}

const entry = ({ id, atMs, conversation }: EntryOptions): FakeStreamRow =>
  messageEntry(
    entryIdOf(AT + atMs, id),
    messageSource({
      id,
      person: KAI,
      text: id,
      createdAt: AT + atMs,
      postId: conversation === null ? null : postIdOf(conversation),
      filing: conversation === null ? "pending" : "machine",
    }),
  );

const sent = (overrides: Partial<LocalMessage>): LocalMessage => ({
  id: "local-1",
  atMs: 5000,
  personId: "theo",
  text: "looking into it now",
  conversation: null,
  filing: "pending",
  replyToId: null,
  ...overrides,
});

const STREAM = [
  entry({ id: "m1", atMs: 1000, conversation: "hero-copy" }),
  entry({ id: "m2", atMs: 2000, conversation: "team-price" }),
  entry({ id: "m3", atMs: 3000, conversation: null }),
  entry({ id: "local-1", atMs: 5000, conversation: null }),
  entry({ id: "m9", atMs: 9000, conversation: "demo-cut" }),
];

const place = (message: LocalMessage) => {
  const [placed] = placeLocalMessages({
    local: { ...NO_LOCAL_EDITS, sent: [message] },
    stream: STREAM,
  }).sent;

  return placed;
};

describe("placeLocalMessages", () => {
  it("files an inline reply into the replied message's conversation", () => {
    expect(place(sent({ replyToId: "m1" }))).toMatchObject({
      conversation: "hero-copy",
      filing: "machine",
    });
  });

  it("files a plain message into the last filed conversation before it", () => {
    expect(place(sent({}))).toMatchObject({ conversation: "team-price", filing: "machine" });
  });

  it("keeps an acknowledgement as small talk", () => {
    expect(place(sent({ text: "thanks!" }))).toMatchObject({
      conversation: null,
      filing: "machine",
    });
  });

  it("leaves explicit and corrected messages alone", () => {
    const explicit = sent({ conversation: "demo-cut", filing: "explicit" });

    expect(place(explicit)).toStrictEqual(explicit);
  });
});
