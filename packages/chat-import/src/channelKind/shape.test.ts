import type { ShapeMessage } from "./types.ts";
import { describe, expect, it } from "@effect/vitest";
import { Array } from "effect";
import { channelShape } from "./shape.ts";

const MINUTE = 60_000;

const message = (fields: Partial<ShapeMessage> & Pick<ShapeMessage, "authorId">): ShapeMessage => ({
  atMs: 0,
  isReply: false,
  chars: 40,
  ...fields,
});

describe("channelShape", () => {
  it("reads an empty sample as all zeroes", () => {
    expect(channelShape([])).toStrictEqual({
      sampledMessages: 0,
      topLevelMessages: 0,
      topLevelAuthors: 0,
      topAuthorsShare: 0,
      people: 0,
      replyOnlyPeople: 0,
      exchangeShare: 0,
      medianTopLevelChars: 0,
      threadReplies: 0,
    });
  });

  it("counts posters, people who only reply and the share of the three busiest posters", () => {
    const shape = channelShape([
      ...Array.makeBy(6, (index) => message({ authorId: "ceo", atMs: index * 60 * MINUTE })),
      ...Array.makeBy(2, (index) => message({ authorId: "cto", atMs: (index + 10) * 60 * MINUTE })),
      message({ authorId: "ops", atMs: 20 * 60 * MINUTE }),
      message({ authorId: "intern", atMs: 21 * 60 * MINUTE }),
      message({ authorId: "ada", atMs: 5 * MINUTE, isReply: true }),
      message({ authorId: "grace", atMs: 6 * MINUTE, isReply: true }),
      message({ authorId: "ceo", atMs: 7 * MINUTE, isReply: true }),
    ]);

    expect(shape.sampledMessages).toBe(13);
    expect(shape.topLevelMessages).toBe(10);
    expect(shape.topLevelAuthors).toBe(4);
    expect(shape.topAuthorsShare).toBeCloseTo(0.9);
    expect(shape.people).toBe(6);
    expect(shape.replyOnlyPeople).toBe(2);
    expect(shape.threadReplies).toBe(3);
  });

  it("counts a top-level message as an exchange only when someone else wrote the one before it within five minutes", () => {
    const shape = channelShape([
      message({ authorId: "ada", atMs: 0 }),
      message({ authorId: "grace", atMs: MINUTE }),
      message({ authorId: "grace", atMs: 2 * MINUTE }),
      message({ authorId: "ada", atMs: 30 * MINUTE }),
      message({ authorId: "linus", atMs: 31 * MINUTE }),
    ]);

    expect(shape.exchangeShare).toBeCloseTo(2 / 4);
  });

  it("orders by time before pairing, whatever order the sample arrives in", () => {
    const ordered = [
      message({ authorId: "ada", atMs: 0 }),
      message({ authorId: "grace", atMs: MINUTE }),
      message({ authorId: "ada", atMs: 2 * MINUTE }),
    ];

    expect(channelShape(Array.reverse(ordered))).toStrictEqual(channelShape(ordered));
  });

  it("takes the median length of top-level messages and ignores replies", () => {
    const shape = channelShape([
      message({ authorId: "ada", chars: 10 }),
      message({ authorId: "ada", chars: 400, atMs: 1 }),
      message({ authorId: "ada", chars: 900, atMs: 2 }),
      message({ authorId: "grace", chars: 5000, atMs: 3, isReply: true }),
    ]);

    expect(shape.medianTopLevelChars).toBe(400);
  });
});
