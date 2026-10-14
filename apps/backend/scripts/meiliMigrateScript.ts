import type { JSONContent } from "@tiptap/core";
import { PrismaPg } from "@prisma/adapter-pg";
import {
  buildDecisionDocument,
  buildPostDocument,
  CURRENT_FOR_POST,
  DECISION_SEARCH_SELECT,
  POST_SEARCH_INCLUDE,
} from "@reintersect/background-jobs/meilisearchDocuments";
import { PrismaClient } from "@reintersect/database";
import { S3Service } from "@reintersect/effect/services";
import { userDisplayName } from "@reintersect/effect/utils";
import { convertToMarkdown, convertToPlainText } from "@reintersect/tiptap/server";
import { Effect, ManagedRuntime } from "effect";
import { Meilisearch } from "meilisearch";
import { waitForMeilisearchTasks } from "./meiliTasks";

interface GetFileOptions {
  key: string | null;
}

const INDEX_BATCH_SIZE = 50;

const getFile = ({ key }: GetFileOptions) => {
  if (!key) return undefined;

  if (process.env.APP_STAGE === "production") {
    return `https://apollo.cdn.reintersect.com/${key}`;
  }
  return `https://${process.env.APP_STAGE}.apollo.cdn-internal.corp.reintersect.com/${key}`;
};

const addDocumentsInBatches = async <Document>(
  documents: Document[],
  addBatch: (batch: Document[]) => Promise<{ taskUid: number }>,
) => {
  const taskUids: number[] = [];
  const batches = Array.from(
    { length: Math.ceil(documents.length / INDEX_BATCH_SIZE) },
    (_, batchIndex) => {
      const start = batchIndex * INDEX_BATCH_SIZE;
      return documents.slice(start, start + INDEX_BATCH_SIZE);
    },
  );

  for (const batch of batches) {
    const task = await addBatch(batch);
    taskUids.push(task.taskUid);
  }

  return taskUids;
};

if (!process.env.MEILISEARCH_URL) {
  throw new Error("MEILISEARCH_URL is not set");
}

if (!process.env.MEILISEARCH_MASTER_KEY) {
  throw new Error("MEILISEARCH_MASTER_KEY is not set");
}
const meili = new Meilisearch({
  host: process.env.MEILISEARCH_URL,
  apiKey: process.env.MEILISEARCH_MASTER_KEY,
});

const membersIndex = meili.index("members");
const circlesIndex = meili.index("circles");
const postsIndex = meili.index("posts");
const commentsIndex = meili.index("comments");
const decisionsIndex = meili.index("decisions");

const adapter = new PrismaPg({ connectionString: process.env.DATABASE_URL });
const prisma = new PrismaClient({ adapter });
const documentRuntime = ManagedRuntime.make(S3Service.Default);
const indexingTaskUids: number[] = [];

console.log("Getting all members");
const allMembers = await prisma.member.findMany({
  include: {
    user: true,
  },
  where: {
    user: {
      firstName: {
        not: null,
      },
      lastName: {
        not: null,
      },
    },
  },
});
console.log(`Found ${allMembers.length} members`);

console.log("Adding members to MeiliSearch");
const membersMapped = allMembers.map(
  ({
    id,
    userId,
    subtitle,
    user: { firstName, lastName, image, email, name },
    organizationId,
    createdAt,
    deactivated,
  }) => ({
    id,
    userId,
    firstName,
    lastName,
    subtitle,
    avatar: getFile({ key: image }),
    orgId: organizationId,
    createdAt: Math.floor(new Date(createdAt).getTime() / 1000),
    deactivated,
    name: userDisplayName({ firstName, lastName, name }),
    email: email,
  }),
);

indexingTaskUids.push(
  ...(await addDocumentsInBatches(membersMapped, (batch) =>
    membersIndex.addDocuments(batch, { primaryKey: "id" }),
  )),
);
console.log("Members added to MeiliSearch");

console.log("Getting all circles");
const allCircles = await prisma.team.findMany();
console.log(`Found ${allCircles.length} circles`);

console.log("Adding circles to MeiliSearch");
const circlesMapped = allCircles.map(({ id, name, description, emoji, image, orgId, slug }) => ({
  id,
  name,
  description,
  emoji,
  slug,
  image: getFile({ key: image }),
  orgId,
}));
indexingTaskUids.push(
  ...(await addDocumentsInBatches(circlesMapped, (batch) =>
    circlesIndex.addDocuments(batch, { primaryKey: "id" }),
  )),
);
console.log("Circles added to MeiliSearch");

console.log("Getting all posts");
const allPosts = await prisma.teamMessageBoardPost.findMany({
  include: POST_SEARCH_INCLUDE,
});
console.log(`Found ${allPosts.length} posts`);

console.log("Adding posts to MeiliSearch");
const postsMapped = await Promise.all(
  allPosts.map((post) => buildPostDocument(post).pipe(documentRuntime.runPromise)),
);
indexingTaskUids.push(
  ...(await addDocumentsInBatches(postsMapped, (batch) =>
    postsIndex.addDocuments(batch, { primaryKey: "id" }),
  )),
);
console.log("Posts added to MeiliSearch");

console.log("Getting all current decisions");
const allDecisions = await prisma.teamMessageBoardPostDecision.findMany({
  select: DECISION_SEARCH_SELECT,
  where: CURRENT_FOR_POST,
});
console.log(`Found ${allDecisions.length} current decisions`);

console.log("Adding decisions to MeiliSearch");
const decisionsMapped = await Promise.all(
  allDecisions.map((decision) => buildDecisionDocument(decision).pipe(documentRuntime.runPromise)),
);
indexingTaskUids.push(
  ...(await addDocumentsInBatches(decisionsMapped, (batch) =>
    decisionsIndex.addDocuments(batch, { primaryKey: "id" }),
  )),
);
console.log("Decisions added to MeiliSearch");

console.log("Getting all comments");
const allComments = await prisma.teamMessageBoardPostComment.findMany({
  where: { postId: { not: null } },
  include: {
    post: { include: { team: { select: { orgId: true } } } },
  },
});
console.log(`Found ${allComments.length} comments`);

console.log("Adding comments to MeiliSearch");
const commentsMapped = allComments.map(
  ({
    id,
    postId,
    repliesToId,
    content,
    authorId,
    createdAt,
    post: {
      teamId,
      team: { orgId },
    },
  }) => ({
    id,
    orgId,
    teamId,
    postId,
    ...(repliesToId === null ? {} : { parentId: repliesToId }),
    author: authorId,
    circle: teamId,
    post: postId,
    createdAt: Math.floor(new Date(createdAt).getTime() / 1000),
    content: content as JSONContent,
    contentMarkdown: Effect.runSync(convertToMarkdown("comments", content as JSONContent)),
    contentWithoutMarkdown: Effect.runSync(convertToPlainText("comments", content as JSONContent)),
  }),
);
indexingTaskUids.push(
  ...(await addDocumentsInBatches(commentsMapped, (batch) =>
    commentsIndex.addDocuments(batch, { primaryKey: "id" }),
  )),
);
console.log("Comments added to MeiliSearch");

await waitForMeilisearchTasks(meili, indexingTaskUids);
await documentRuntime.dispose();
await prisma.$disconnect();
console.log("MeiliSearch migration complete");
