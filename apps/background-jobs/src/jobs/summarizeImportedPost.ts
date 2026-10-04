import { ACTOR_IDENTITY_SELECT, PrismaService } from "@reintersect/database";
import { withAiTrace } from "@reintersect/effect/services";
import { actorIdentity } from "@reintersect/effect/utils";
import { convertToMarkdown } from "@reintersect/tiptap/server";
import { Effect, Option, Schema } from "effect";
import { withImportAiPrivacy } from "#chatImport/aiPrivacy";
import { validTitleDocument } from "#chatImport/promotionContent";
import { generateVoiceTitle, voiceTitlesActive } from "#chatImport/titleVoiceModel";
import { loadTitleVoiceInput } from "#chatImport/titleVoiceSource";
import { summarizePost } from "#jobs/createAISummaryAndNotify.utils";
import { createJob } from "#lib/jobs/index";
import { SearchSyncScheduler } from "#services/searchSync";

interface VoiceTitleOptions {
  readonly postId: string;
  readonly userId: string;
  readonly orgId: string;
  readonly teamId: string;
}

const voiceTitleDocument = Effect.fn("SummarizeImportedPostJob.voiceTitle")(function* ({
  postId,
  userId,
  orgId,
  teamId,
}: VoiceTitleOptions) {
  const input = yield* loadTitleVoiceInput(postId);

  if (Option.isNone(input)) return Option.none();

  const generated = yield* generateVoiceTitle({ postId, input: input.value }).pipe(
    withAiTrace({
      name: "slack_import_title",
      sessionId: postId,
      distinctId: userId,
      groups: { organization: orgId, team: teamId },
      properties: { feature: "slack_import_title", post_id: postId, team_id: teamId },
    }),
    Effect.map(({ title }) => title),
    Effect.catchTag("ChatImportTitleError", () =>
      Effect.logWarning("Kept the first sentence title of an imported conversation", {
        postId,
      }).pipe(Effect.as(Option.none<string>())),
    ),
  );

  if (Option.isNone(generated)) return Option.none();

  return yield* validTitleDocument(generated.value).pipe(Effect.option);
});

export const SummarizeImportedPost = createJob({
  id: "summarize-imported-post",
  payload: Schema.Struct({ postId: Schema.String, userId: Schema.String }),
  concurrency: 2,
  run: Effect.fn("SummarizeImportedPostJob.run")(function* ({ postId, userId }) {
    const db = yield* PrismaService;
    const searchSync = yield* SearchSyncScheduler;

    yield* Effect.annotateCurrentSpan({ postId, userId });
    const post = yield* db.teamMessageBoardPost
      .findUnique({
        where: { id: postId },
        include: {
          author: { select: ACTOR_IDENTITY_SELECT },
          team: { select: { name: true, orgId: true } },
        },
      })
      .pipe(Effect.map(Option.fromNullable));

    if (Option.isNone(post)) return;

    const source = yield* db.chatArchiveMessage.findUnique({
      where: { postId },
      select: { provider: true },
    });
    const privacy = withImportAiPrivacy(source?.provider ?? null);
    const { author, content, editedAt, team, teamId, title } = post.value;
    const voiceActive = (yield* voiceTitlesActive) && editedAt === null;
    const voiceTitle = yield* Effect.if(voiceActive, {
      onTrue: () => voiceTitleDocument({ postId, userId, orgId: team.orgId, teamId }),
      onFalse: () => Effect.succeed(Option.none()),
    }).pipe(privacy);
    const contentMarkdown = yield* convertToMarkdown("posts", content);
    const titleMarkdown = yield* convertToMarkdown("title", title);
    const { contentSummary, betterTitle } = yield* summarizePost({
      orgId: team.orgId,
      userId,
      teamId,
      postId,
      authorName: actorIdentity(author).name,
      teamName: team.name,
      titleMarkdown,
      contentMarkdown,
    }).pipe(privacy);

    yield* Effect.annotateCurrentSpan({ "slack_import.voice_title": Option.isSome(voiceTitle) });
    yield* Effect.forEach(Option.toArray(voiceTitle), (document) =>
      db.teamMessageBoardPost.updateMany({
        where: { id: postId, editedAt: null },
        data: { title: document },
      }),
    );
    yield* db.teamMessageBoardPost.update({
      where: { id: postId },
      data: { aiGeneratedSummary: contentSummary, aiGeneratedTitle: betterTitle },
    });
    yield* searchSync.schedulePostSync(postId);
  }),
});
