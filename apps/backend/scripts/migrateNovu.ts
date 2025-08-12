import { novu } from "@/novu";
import { db } from "@/db";
import { getFile } from "@/fs";

export const migrateMembersToNovu = async () => {
  const { result: members } = await db.member.findMany({
    include: {
      user: true,
      organization: true,
    },
    cache: false,
  });

  console.log(`found ${members.length} members`);

  for (const member of members) {
    await novu.subscribers.create({
      subscriberId: member.id,
      email: member.user.email,
      firstName: member.user.firstName,
      lastName: member.user.lastName,
      avatar: member.user.image ? getFile({ key: member.user.image }) : undefined,
      data: {
        userId: member.user.id,
        orgId: member.organization.id,
      },
    });
  }
};

export const migrateCirclesToNovu = async () => {
  const { result: circles } = await db.team.findMany({ cache: false });

  console.log(`found ${circles.length} circles`);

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
