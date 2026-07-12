import type { JSONContent } from "@tiptap/core";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@reintersect/database";
import { __convertToMarkdown as convertToMarkdown } from "@reintersect/tiptap/utils";
import { Meilisearch } from "meilisearch";
import removeMarkdown from "remove-markdown";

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

  for (let start = 0; start < documents.length; start += INDEX_BATCH_SIZE) {
    const task = await addBatch(documents.slice(start, start + INDEX_BATCH_SIZE));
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

const adapter = new PrismaPg({ connectionString: process.env.DATABASE_URL });
const prisma = new PrismaClient({ adapter });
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
    user: { firstName, lastName, image, email },
    organizationId,
    createdAt,
  }) => ({
    id,
    userId,
    firstName,
    lastName,
    subtitle,
    avatar: getFile({ key: image }),
    orgId: organizationId,
    createdAt: Math.floor(new Date(createdAt).getTime() / 1000),
    name: `${firstName} ${lastName}`,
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
const circlesMapped = allCircles.map(({ id, name, emoji, image, orgId, slug }) => ({
  id,
  name,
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
  include: {
    author: {
      include: {
        user: true,
      },
    },
    team: {
      include: {
        org: true,
      },
    },
  },
  where: {
    aiGeneratedSummary: {
      not: null,
    },
    aiGeneratedTitle: {
      not: null,
    },
    author: {
      user: {
        firstName: {
          not: null,
        },
        lastName: {
          not: null,
        },
      },
    },
  },
});
console.log(`Found ${allPosts.length} posts`);

console.log("Adding posts to MeiliSearch");
const postsMapped = allPosts.map(
  ({
    id,
    teamId,
    title,
    content,
    aiGeneratedSummary,
    aiGeneratedTitle,
    author: {
      user: { firstName, lastName, email, image },
    },
    createdAt,
    team: { orgId },
    team: { slug, emoji, name },
    author: { subtitle },
  }) => ({
    id,
    orgId,
    teamId,
    title,
    titleMarkdown: convertToMarkdown(title as JSONContent, "title"),
    titleWithoutMarkdown: removeMarkdown(convertToMarkdown(title as JSONContent, "title")),
    content: content as JSONContent,
    contentMarkdown: convertToMarkdown(content as JSONContent, "posts"),
    contentWithoutMarkdown: removeMarkdown(convertToMarkdown(content as JSONContent, "posts")),
    summary: aiGeneratedSummary,
    summaryWithoutMarkdown: removeMarkdown(aiGeneratedSummary!),
    betterTitle: aiGeneratedTitle,
    authorFirstName: firstName,
    authorLastName: lastName,
    authorEmail: email,
    authorAvatar: getFile({ key: image }),
    authorSubtitle: subtitle,
    teamSlug: slug,
    teamEmoji: emoji,
    teamName: name,
    createdAt: Math.floor(new Date(createdAt).getTime() / 1000),
  }),
);
indexingTaskUids.push(
  ...(await addDocumentsInBatches(postsMapped, (batch) =>
    postsIndex.addDocuments(batch, { primaryKey: "id" }),
  )),
);
console.log("Posts added to MeiliSearch");

console.log("Getting all comments");
const allComments = await prisma.teamMessageBoardPostComment.findMany({
  include: {
    post: {
      include: { team: true, author: true },
    },
    author: {
      include: {
        user: true,
      },
    },
  },
  where: {
    author: {
      user: {
        firstName: {
          not: null,
        },
        lastName: {
          not: null,
        },
      },
    },
  },
});
console.log(`Found ${allComments.length} comments`);

console.log("Adding comments to MeiliSearch");
const commentsMapped = allComments.map(
  ({
    id,
    postId,
    content,
    author: {
      subtitle,
      user: { firstName, lastName, email, image },
    },
    createdAt,
    post: {
      teamId,
      team: { orgId, slug, emoji, name },
      title,
      aiGeneratedSummary,
    },
  }) => ({
    id,
    orgId,
    teamId,
    teamSlug: slug,
    teamEmoji: emoji,
    teamName: name,
    postId,
    createdAt: Math.floor(new Date(createdAt).getTime() / 1000),
    content: content as JSONContent,
    contentMarkdown: convertToMarkdown(content as JSONContent, "comments"),
    contentWithoutMarkdown: removeMarkdown(convertToMarkdown(content as JSONContent, "comments")),
    authorFirstName: firstName,
    authorLastName: lastName,
    authorEmail: email,
    authorAvatar: getFile({ key: image }),
    authorSubtitle: subtitle,
    repliesToPostId: postId,
    repliesToPostTitleMarkdown: convertToMarkdown(title as JSONContent, "title"),
    repliesToPostSummaryMarkdown: aiGeneratedSummary!,
  }),
);
indexingTaskUids.push(
  ...(await addDocumentsInBatches(commentsMapped, (batch) =>
    commentsIndex.addDocuments(batch, { primaryKey: "id" }),
  )),
);
console.log("Comments added to MeiliSearch");

await meili.tasks.waitForTasks(indexingTaskUids);
await prisma.$disconnect();
console.log("MeiliSearch migration complete");
