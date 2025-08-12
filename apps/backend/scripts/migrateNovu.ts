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
    const res = await novu.subscribers.create({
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

    console.log(res);

    // console.log(`created subscriber ${res.result.subscriberId}`);
  }
};

export const migrateCirclesToNovu = async () => {
  const { result: circles } = await db.team.findMany({ cache: false });

  console.log(`found ${circles.length} circles`);

  for (const circle of circles) {
    const res = await novu.topics.create({
      key: `org::${circle.orgId}::circle::${circle.id}`,
      name: circle.name,
    });

    // console.log(`created topic ${res.result.key}`);
  }
};

export const migrateEverythingToNovu = async () => {
  await migrateMembersToNovu();
  await migrateCirclesToNovu();
};

console.log("Migrating everything to Novu");
await migrateEverythingToNovu();
console.log("Done");
