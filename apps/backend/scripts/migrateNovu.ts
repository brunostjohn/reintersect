import { novu } from "@/novu";
import { db } from "@/db";
import { getFile } from "@/fs";

export const migrateMembersToNovu = async () => {
  const { result: users } = await db.user.findMany({});

  for (const user of users) {
    await novu.subscribers.create({
      subscriberId: user.id,
      email: user.email,
      firstName: user.firstName,
      lastName: user.lastName,
      avatar: user.image ? getFile({ key: user.image }) : undefined,
      data: {
        userId: user.id,
      },
    });
  }
};

export const migrateCirclesToNovu = async () => {
  const { result: circles } = await db.team.findMany({});

  for (const circle of circles) {
    await novu.topics.create({
      key: `org::${circle.orgId}::circle::${circle.id}`,
      name: circle.name,
    });
  }
};

export const migrateEverythingToNovu = async () => {
  await migrateMembersToNovu();
  await migrateCirclesToNovu();
};

console.log("Migrating everything to Novu");
await migrateEverythingToNovu();
console.log("Done");
