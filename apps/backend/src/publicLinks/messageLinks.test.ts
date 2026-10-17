import { describe, expect, it } from "@effect/vitest";
import { BackgroundJobsTest } from "@reintersect/background-jobs/test";
import { Effect } from "effect";
import { MockConfigProvider } from "#__test__/config";
import { runInServerTransaction } from "#__test__/serverTransaction";
import { seedChatConversationLink, seedChatMessageLink } from "./chatLinkFixtures";
import { revalidateCorrectedPublicLinks } from "./messageLinks";
import { createPublicLinksTestLayer } from "./testFixtures";

const scheduledRevalidations = Effect.gen(function* () {
  const jobs = yield* BackgroundJobsTest;

  return (yield* jobs.getScheduledJobs).filter(({ jobId }) => jobId === "revalidate-public-links");
});

describe("revalidateCorrectedPublicLinks", () => {
  it.scoped(
    "revalidates a corrected conversation's link and a moved message's link after commit",
    Effect.fn(
      function* () {
        const conversation = yield* seedChatConversationLink("whole");
        const message = yield* seedChatMessageLink();
        const untouched = yield* seedChatConversationLink("outcome");

        yield* runInServerTransaction(
          revalidateCorrectedPublicLinks({
            postIds: [conversation.postId],
            messageIds: [message.messageId],
          }),
        );

        const scheduled = yield* scheduledRevalidations;

        expect(scheduled).toEqual([
          expect.objectContaining({
            payload: {
              links: expect.arrayContaining([
                { kind: "chatConversation", token: conversation.token },
                { kind: "chatMessage", token: message.token },
              ]),
            },
          }),
        ]);
        expect(JSON.stringify(scheduled)).not.toContain(untouched.token);
      },
      Effect.provide(createPublicLinksTestLayer()),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.scoped(
    "schedules nothing when a correction touches no conversation or message",
    Effect.fn(
      function* () {
        yield* seedChatConversationLink("whole");

        yield* runInServerTransaction(
          revalidateCorrectedPublicLinks({ postIds: [], messageIds: [] }),
        );

        expect(yield* scheduledRevalidations).toEqual([]);
      },
      Effect.provide(createPublicLinksTestLayer()),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );
});
