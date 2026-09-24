import { PrismaPg } from "@prisma/adapter-pg";
import {
  AUSTIN_MEMBER_ID,
  BRUNO_MEMBER_ID,
  FABIA_MEMBER_ID,
  FRENS_TEAM_ID,
  PrismaClient,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { LOADTEST_THREAD_POST_ID, picsumAvatarUrl } from "@reintersect/database/loadtestContent";

if (!process.env.DATABASE_URL) {
  throw new Error("DATABASE_URL is not set");
}

const ID_PREFIX = "loadtest-notif-";
const NOTIFICATION_COUNT = Number(process.env.LOADTEST_NOTIFICATIONS ?? 600);

const db = new PrismaClient({
  adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }),
});

const SUBJECTS = [
  "Austin Powers replied to your post",
  "Fabia Becaus mentioned you",
  "New activity in All Hands",
  "Your post got a reaction",
  "Someone subscribed to your thread",
];

const BODIES = [
  "Load test notification body with enough text to wrap onto a second line in the list.",
  "Short body.",
  "A medium length notification body that exercises the two-line layout used by the real item.",
];

const REPLY_AUTHORS = [
  { id: AUSTIN_MEMBER_ID, firstName: "Austin", lastName: "Powers", avatar: picsumAvatarUrl(2) },
  { id: FABIA_MEMBER_ID, firstName: "Fabia", lastName: "Becaus", avatar: picsumAvatarUrl(3) },
  { id: BRUNO_MEMBER_ID, firstName: "Bruno", lastName: "St John", avatar: picsumAvatarUrl(1) },
  { id: "loadtest-author-goose", firstName: "Goose", lastName: "McLoadtest", avatar: null },
];

const THREAD_PATH = `/circles/frens/conversation/${LOADTEST_THREAD_POST_ID}`;

interface ReplyTargets {
  topLevelIds: string[];
  subreplies: { id: string; repliesToId: string }[];
}

interface VariantOptions {
  index: number;
  targets: ReplyTargets;
}

const replyData = (workflow: string, extra: Record<string, unknown>) => ({
  circleId: FRENS_TEAM_ID,
  workflow,
  workflowVariant: "single",
  tags: ["circles", "posts"],
  postId: LOADTEST_THREAD_POST_ID,
  ...extra,
});

const replyKeys = (replyIds: string[]) => ({
  tags: ["circles", "posts"],
  deleteKeys: [
    `team::${FRENS_TEAM_ID}`,
    `post::${LOADTEST_THREAD_POST_ID}`,
    ...replyIds.map((id) => `reply::${id}`),
  ],
  readKeys: [`post::${LOADTEST_THREAD_POST_ID}`],
});

const notificationVariant = ({ index, targets }: VariantOptions) => {
  const topLevel = targets.topLevelIds[index % targets.topLevelIds.length];
  const subreply = targets.subreplies[index % targets.subreplies.length];

  switch (index % 6) {
    case 1:
      return {
        avatar: null,
        data: replyData("new-post-activity", { replyAuthors: [REPLY_AUTHORS[index % 2]] }),
        redirectUrl: `${THREAD_PATH}#reply-${topLevel}`,
        notificationType: "new-post-activity",
        ...replyKeys([topLevel]),
      };
    case 2:
      return {
        avatar: null,
        data: replyData("new-post-activity", {
          workflowVariant: "multiple",
          replyAuthors: REPLY_AUTHORS.slice(0, 2 + (index % 3)),
        }),
        redirectUrl: `${THREAD_PATH}#reply-${topLevel}`,
        notificationType: "new-post-activity",
        ...replyKeys([topLevel]),
      };
    case 3:
      return {
        avatar: null,
        data: replyData("new-post-activity", { replyAuthors: [REPLY_AUTHORS[index % 3]] }),
        redirectUrl: `${THREAD_PATH}#reply-${subreply.repliesToId}-subreply-${subreply.id}`,
        notificationType: "new-post-activity",
        ...replyKeys([subreply.repliesToId, subreply.id]),
      };
    case 4:
      return {
        avatar: picsumAvatarUrl(index),
        data: { workflow: "digest", tags: ["circles"] },
        redirectUrl: THREAD_PATH,
        notificationType: "digest",
        tags: ["circles"],
        deleteKeys: [`team::${FRENS_TEAM_ID}`],
        readKeys: [],
      };
    case 5:
      return {
        avatar: null,
        data: replyData("new-post-activity", { replyAuthors: [REPLY_AUTHORS[index % 4]] }),
        redirectUrl: THREAD_PATH,
        notificationType: "new-post-activity",
        ...replyKeys([]),
      };
    default:
      return {
        avatar: null,
        data: {},
        redirectUrl: "/",
        notificationType: "new-post-activity",
        tags: [],
        deleteKeys: [],
        readKeys: [],
      };
  }
};

const main = async () => {
  const member = await db.member.findFirst({
    where: { id: BRUNO_MEMBER_ID, organizationId: REINTERSECT_ORG_ID },
    select: { id: true },
  });

  if (!member) {
    throw new Error("Seed member not found — run the normal seed first.");
  }

  const removed = await db.notification.deleteMany({ where: { id: { startsWith: ID_PREFIX } } });

  if (process.env.LOADTEST_CLEAN === "1") {
    console.log(`Removed ${removed.count} load-test notifications.`);
    return;
  }

  const threadReplies = await db.teamMessageBoardPostComment.findMany({
    where: { postId: LOADTEST_THREAD_POST_ID },
    orderBy: { createdAt: "asc" },
    select: { id: true, repliesToId: true },
  });
  const targets: ReplyTargets = {
    topLevelIds: threadReplies.filter((reply) => !reply.repliesToId).map((reply) => reply.id),
    subreplies: threadReplies.flatMap((reply) =>
      reply.repliesToId ? [{ id: reply.id, repliesToId: reply.repliesToId }] : [],
    ),
  };

  if (targets.topLevelIds.length === 0 || targets.subreplies.length === 0) {
    throw new Error("Load-test thread replies not found — run loadtest-replies first.");
  }

  const base = Date.now() - NOTIFICATION_COUNT * 60_000;

  await db.notification.createMany({
    data: Array.from({ length: NOTIFICATION_COUNT }, (_unused, index) => {
      const at = new Date(base + index * 60_000);
      const isRead = index % 3 === 0;

      return {
        id: `${ID_PREFIX}${index}`,
        memberId: member.id,
        subject: `${SUBJECTS[index % SUBJECTS.length]} (#${index})`,
        body: BODIES[index % BODIES.length],
        isRead,
        readAt: isRead ? at : null,
        createdAt: at,
        updatedAt: at,
        ...notificationVariant({ index, targets }),
      };
    }),
  });

  console.log(
    `Replaced ${removed.count} and inserted ${NOTIFICATION_COUNT} load-test notifications ` +
      "(avatars, mosaics, reply/subreply permalinks, bare-avatar, and plain variants).",
  );
};

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => db.$disconnect());
