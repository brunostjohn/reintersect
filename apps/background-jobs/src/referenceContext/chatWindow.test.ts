import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import {
  ALL_HANDS_TEAM_ID,
  BRUNO_MEMBER_ID,
  createAllDbsLayer,
  FRENS_TEAM_ID,
} from "@reintersect/zero/test";
import { Effect, Option } from "effect";
import { renderChatWindow } from "#referenceContext/chatWindow";

const HOST_ID = "chat-window-host";
const NOW = Date.UTC(2020, 0, 6, 12);

const doc = (text: string) => ({
  type: "doc",
  content: [{ type: "paragraph", content: [{ type: "text", text }] }],
});

interface SeedMessageOptions {
  readonly id: string;
  readonly text: string;
  readonly minutesAgo: number;
  readonly teamId?: string;
  readonly inStream?: boolean;
  readonly internal?: boolean;
}

const seedMessage = Effect.fn("test.seedChatWindowMessage")(function* ({
  id,
  text,
  minutesAgo,
  teamId = ALL_HANDS_TEAM_ID,
  inStream = true,
  internal = false,
}: SeedMessageOptions) {
  const db = yield* PrismaService;

  const createdAt = new Date(NOW - minutesAgo * 60_000);

  yield* db.teamMessageBoardPostComment.create({
    data: {
      id,
      postId: null,
      teamId,
      authorId: BRUNO_MEMBER_ID,
      content: doc(text),
      internal,
      createdAt,
    },
  });
  yield* db.circleStreamEntry
    .create({ data: { id: `${id}-entry`, teamId, kind: "message", messageId: id, createdAt } })
    .pipe(Effect.when(() => inStream));
});

const seedWindow = Effect.gen(function* () {
  yield* seedMessage({ id: "chat-window-early", text: "the digest queue stalls", minutesAgo: 5 });
  yield* seedMessage({
    id: "chat-window-internal",
    text: "internal margin note",
    minutesAgo: 4,
    internal: true,
  });
  yield* seedMessage({
    id: "chat-window-elsewhere",
    text: "another circle talking",
    minutesAgo: 3,
    teamId: FRENS_TEAM_ID,
  });
  yield* seedMessage({
    id: "chat-window-unstreamed",
    text: "not in the stream",
    minutesAgo: 2,
    inStream: false,
  });
  yield* seedMessage({ id: HOST_ID, text: "Sharing the page on stalls.", minutesAgo: 1 });
  yield* seedMessage({ id: "chat-window-later", text: "said after the link", minutesAgo: 0 });
});

describe("renderChatWindow", () => {
  it.effect(
    "reads the circle's stream up to the message that shares the link and ends with it",
    () =>
      Effect.gen(function* () {
        yield* seedWindow;

        const rendered = Option.getOrThrow(
          yield* renderChatWindow({ commentId: HOST_ID, sharedOnly: false }),
        );

        expect(rendered.transcript).toContain("the digest queue stalls");
        expect(rendered.transcript).toContain("internal margin note");
        expect(rendered.transcript).not.toContain("another circle talking");
        expect(rendered.transcript).not.toContain("not in the stream");
        expect(rendered.transcript).not.toContain("said after the link");
        expect(
          rendered.transcript.endsWith(
            "(this message shares the link): Sharing the page on stalls.",
          ),
        ).toBe(true);
        expect(rendered.prose).toContain("the digest queue stalls");
        expect(rendered.hostContent).toEqual(doc("Sharing the page on stalls."));
        expect(rendered.discordContent).toBe(false);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 60_000 },
  );

  it.effect(
    "leaves internal messages out when the line may cross a connection",
    () =>
      Effect.gen(function* () {
        yield* seedWindow;

        const rendered = Option.getOrThrow(
          yield* renderChatWindow({ commentId: HOST_ID, sharedOnly: true }),
        );

        expect(rendered.transcript).not.toContain("internal margin note");
        expect(rendered.transcript).toContain("Sharing the page on stalls.");
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 60_000 },
  );

  it.effect(
    "finds nothing for a message that is not in a circle",
    () =>
      Effect.gen(function* () {
        expect(yield* renderChatWindow({ commentId: "missing", sharedOnly: false })).toEqual(
          Option.none(),
        );
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 60_000 },
  );
});
