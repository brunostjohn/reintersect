import type { JSONContent } from "@tiptap/core";
import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import { CHAT_MESSAGE_REFERENCES_JOB } from "@reintersect/background-jobs";
import { BackgroundJobsTest } from "@reintersect/background-jobs/test";
import { ALL_HANDS_TEAM_ID } from "@reintersect/database";
import { createUlid } from "@reintersect/database/ulid";
import { Array, Effect } from "effect";
import { vi } from "vitest";
import {
  BRUNO_CTX,
  createServerTestLayer,
  MockConfigProvider,
  runMutator,
  validParagraphContent,
} from "#__test__/index";
import { circleChatServerMutators } from "#mutations/server/circleChat";
import { commentServerMutators } from "#mutations/server/comment";

vi.mock("#circleChat/flag", async (importOriginal) => {
  const actual = await importOriginal<typeof import("#circleChat/flag")>();
  const effect = await import("effect");

  return { ...actual, circleChatEnabled: () => effect.Effect.succeed(true) };
});

const LINK = "https://example.com/pricing";

const withLink: JSONContent = {
  type: "doc",
  content: [
    {
      type: "paragraph",
      content: [
        { type: "text", text: "Pricing notes: " },
        { type: "text", text: LINK, marks: [{ type: "link", attrs: { href: LINK } }] },
      ],
    },
  ],
};

const send = Effect.fn("test.send")(function* (content: JSONContent, postId?: string) {
  const createdAt = Date.now();
  const id = createId();

  yield* runMutator(circleChatServerMutators.send, {
    args: {
      teamId: ALL_HANDS_TEAM_ID,
      id,
      eventId: createUlid(createdAt),
      createdAt,
      content,
      postId,
    },
    ctx: BRUNO_CTX,
  });

  return id;
});

const bindsFor = Effect.fn("test.bindsFor")(function* (messageId: string) {
  const bgJobs = yield* BackgroundJobsTest;

  const jobs = yield* bgJobs.getScheduledJobs;

  return Array.filter(
    jobs,
    (job) => job.jobId === CHAT_MESSAGE_REFERENCES_JOB && job.payload.messageId === messageId,
  );
});

describe("[zero.server] chat message references", () => {
  it.effect(
    "binds an unfiled message's links on send, and skips a message with nothing to bind",
    Effect.fn(
      function* () {
        const linked = yield* send(withLink);
        const plain = yield* send(validParagraphContent);

        expect(yield* bindsFor(linked)).toHaveLength(1);
        expect(yield* bindsFor(plain)).toStrictEqual([]);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "leaves a message filed on send to its conversation's binder",
    Effect.fn(
      function* () {
        const bgJobs = yield* BackgroundJobsTest;
        const first = yield* send(validParagraphContent);
        const postId = createId();

        yield* runMutator(circleChatServerMutators.startConversation, {
          args: { teamId: ALL_HANDS_TEAM_ID, messageId: first, postId, correctionId: createId() },
          ctx: BRUNO_CTX,
        });

        const filed = yield* send(withLink, postId);
        const jobs = yield* bgJobs.getScheduledJobs;

        expect(yield* bindsFor(filed)).toStrictEqual([]);
        expect(jobs).toEqual(
          expect.arrayContaining([
            expect.objectContaining({ jobId: "bind-post-resources", payload: { postId } }),
          ]),
        );
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "rebinds an unfiled message when it is edited",
    Effect.fn(
      function* () {
        const messageId = yield* send(validParagraphContent);

        yield* runMutator(commentServerMutators.edit, {
          args: { id: messageId, content: withLink },
          ctx: BRUNO_CTX,
        });

        expect(yield* bindsFor(messageId)).toHaveLength(1);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );
});
