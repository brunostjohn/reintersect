import { createId } from "@paralleldrive/cuid2";
import { ALL_HANDS_TEAM_ID, PrismaService, REINTERSECT_ORG_ID } from "@reintersect/database";
import { textDocument } from "@reintersect/tiptap/isomorphic";
import { Array, Effect } from "effect";

export const IMPORTED_PERSON_NAME = "Priya Shah";

const IMPORTED_BOT_NAME = "Deploy Bot";

const UNPOSTED_BOT_NAME = "Standup Bot";

export const PERSON_LINE = "Priya says the Slack migration lands Friday.";

export const BOT_LINE = "Deploy 4512 finished on production.";

export const seedImportedAuthors = Effect.gen(function* () {
  const db = yield* PrismaService;

  const chatImport = yield* db.chatImport.create({
    data: { organizationId: REINTERSECT_ORG_ID, provider: "slack", source: "oauth" },
    select: { id: true },
  });

  yield* db.chatImportPerson.create({
    data: {
      importId: chatImport.id,
      sourceUserId: createId(),
      displayName: UNPOSTED_BOT_NAME,
      isBot: true,
    },
  });

  const [person, bot] = yield* Effect.forEach(
    [
      { displayName: IMPORTED_PERSON_NAME, isBot: false },
      { displayName: IMPORTED_BOT_NAME, isBot: true },
    ],
    ({ displayName, isBot }) =>
      db.actor.create({
        data: {
          kind: "imported",
          displayName,
          chatImportPerson: {
            create: { importId: chatImport.id, sourceUserId: createId(), displayName, isBot },
          },
        },
        select: { id: true },
      }),
  );

  return { personActorId: person.id, botActorId: bot.id };
});

export interface ImportedThreadOptions {
  readonly personActorId: string;
  readonly botActorId: string;
  readonly at: Date;
}

export const seedImportedThread = Effect.fn("test.stories.seedImportedThread")(function* ({
  personActorId,
  botActorId,
  at,
}: ImportedThreadOptions) {
  const db = yield* PrismaService;

  const postId = createId();

  yield* db.teamMessageBoardPost.create({
    data: {
      id: postId,
      teamId: ALL_HANDS_TEAM_ID,
      authorId: botActorId,
      title: textDocument("Deploys"),
      content: textDocument(BOT_LINE),
      createdAt: at,
    },
  });
  yield* db.conversationCard.create({
    data: { id: postId, teamId: ALL_HANDS_TEAM_ID, titleText: "Deploys" },
  });
  yield* db.teamMessageBoardPostComment.createMany({
    data: Array.map(
      [
        { authorId: personActorId, text: PERSON_LINE },
        { authorId: botActorId, text: BOT_LINE },
      ],
      ({ authorId, text }, index) => ({
        id: `${postId}-${index}`,
        postId,
        authorId,
        content: textDocument(text),
        createdAt: new Date(at.getTime() + (index + 1) * 60_000),
      }),
    ),
  });

  return postId;
});
