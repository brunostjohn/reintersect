import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@reintersect/database";

if (!process.env.DATABASE_URL) {
  throw new Error("DATABASE_URL is not set");
}

const adapter = new PrismaPg({ connectionString: process.env.DATABASE_URL });
const prisma = new PrismaClient({ adapter });

console.log("Getting posts...");

const posts = await prisma.teamMessageBoardPost.findMany({
  select: {
    id: true,
  },
});

console.log(`Found ${posts.length} posts`);

for (const post of posts) {
  console.log(`Updating ${post.id}...`);

  const commentCount = await prisma.teamMessageBoardPostComment.count({
    where: {
      postId: post.id,
    },
  });

  await prisma.teamMessageBoardPost.update({
    where: { id: post.id },
    data: { commentCount },
  });

  console.log(`Updated ${post.id} with comment count ${commentCount}`);
}

console.log("Done");
