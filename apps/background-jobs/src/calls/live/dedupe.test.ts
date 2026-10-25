import { describe, expect, it } from "@effect/vitest";
import { Effect } from "effect";
import { isRoomEcho, makePersonalWords, personsSpeakingNow } from "#calls/live/dedupe";

const spoken = (startMs: number, text: string) =>
  text.split(" ").map((word, index) => ({
    startMs: startMs + index * 300,
    endMs: startMs + index * 300 + 250,
    text: word,
    confidence: 0.9,
  }));

const ROOM_RUN = { startMs: 10_000, endMs: 11_500, text: "ship the pricing page on Friday" };

describe("room echo dedupe", () => {
  it("drops a room run the speaker also said into their own laptop", () => {
    expect(
      isRoomEcho({
        run: ROOM_RUN,
        tracks: [
          { personId: "person-bruno", words: spoken(10_200, "ship the pricing page Friday") },
        ],
      }),
    ).toBe(true);
  });

  it("drops loudspeaker bleed from a remote person whatever the voice resolved to", () => {
    expect(
      isRoomEcho({
        run: { ...ROOM_RUN, text: "can you send the quote by Friday" },
        tracks: [
          { personId: "person-bruno", words: spoken(10_000, "sounds good to me") },
          { personId: null, words: spoken(9400, "can you send the quote by Friday") },
        ],
      }),
    ).toBe(true);
  });

  it("keeps room words nobody said on a personal track", () => {
    expect(
      isRoomEcho({
        run: ROOM_RUN,
        tracks: [{ personId: "person-fabia", words: spoken(10_000, "I think the deck is ready") }],
      }),
    ).toBe(false);
    expect(
      isRoomEcho({
        run: ROOM_RUN,
        tracks: [
          { personId: "person-bruno", words: spoken(40_000, "ship the pricing page Friday") },
        ],
      }),
    ).toBe(false);
    expect(isRoomEcho({ run: ROOM_RUN, tracks: [] })).toBe(false);
  });

  it("knows who is speaking on their own track right now", () => {
    const speaking = personsSpeakingNow({
      atMs: 20_000,
      tracks: [
        { personId: "person-bruno", words: spoken(19_000, "right now") },
        { personId: "person-fabia", words: spoken(2000, "much earlier") },
        { personId: null, words: spoken(19_500, "a guest") },
      ],
    });

    expect([...speaking]).toStrictEqual(["person-bruno"]);
  });

  it.effect("remembers recent personal words per track and forgets a track", () =>
    Effect.gen(function* () {
      const words = yield* makePersonalWords;

      yield* words.record({
        trackSid: "TR_bruno",
        personId: "person-bruno",
        words: spoken(10_200, "ship the pricing page Friday"),
      });

      expect(yield* words.echoes(ROOM_RUN)).toBe(true);
      expect([...(yield* words.speakingNow(11_000))]).toStrictEqual(["person-bruno"]);

      yield* words.forget("TR_bruno");

      expect(yield* words.echoes(ROOM_RUN)).toBe(false);
    }),
  );

  it.effect("keeps only the last stretch of a long personal track", () =>
    Effect.gen(function* () {
      const words = yield* makePersonalWords;

      yield* words.record({
        trackSid: "TR_bruno",
        personId: "person-bruno",
        words: spoken(10_200, "ship the pricing page Friday"),
      });
      yield* words.record({
        trackSid: "TR_bruno",
        personId: "person-bruno",
        words: spoken(60_000, "moving on to hiring"),
      });

      expect(yield* words.echoes(ROOM_RUN)).toBe(false);
    }),
  );
});
