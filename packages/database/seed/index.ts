import { db, redis } from "./db";
import "./init";

export async function main() {
  await redis.flushall();

  const bruno = await db.user.create({
    data: {
      id: "cmao5r0yt0000sldml15grfup",
      name: "Bruno St John",
      email: "brunost.john@icloud.com",
      emailVerified: true,
      image: "brunoprofile.jpg",
      firstName: "Bruno",
      lastName: "St John",
    },
  });
  const evan = await db.user.create({
    data: {
      id: "cmao5w8gb0000slryuzgzh5fu",
      name: "Evan",
      email: "gordonevan99@gmail.com",
      emailVerified: true,
      image: "evanprofile.jpg",
      firstName: "Evan",
      lastName: "Gordon",
    },
  });

  const fabia = await db.user.create({
    data: {
      id: "Vo8ZkPZyhxM0NT8aTO6qrgxkqPPZZi1e",
      name: "Fabia Becaus",
      email: "fabia@reintersect.com",
      image: "fabiaprofile.jpg",
      emailVerified: true,
      firstName: "Fabia",
      lastName: "Becaus",
    },
  });

  const brunoRe = await db.user.create({
    data: {
      id: "cmao46f7y0000slj3wzgzqbb2",
      name: "Bruno St John",
      email: "bruno@reintersect.com",
      image: "brunoprofile.jpg",
      emailVerified: true,
      firstName: "Bruno",
      lastName: "St John",
    },
  });

  const austin = await db.user.create({
    data: {
      id: "cmao5w8gb0000slryuzgzh5fi",
      name: "Austin",
      email: "t3hnoobcentral@gmail.com",
      emailVerified: true,
      image: "evanprofile.jpg",
      firstName: "Austin",
      lastName: "Powers",
    },
  });

  const reintersect = await db.organization.create({
    data: {
      id: "cmanzrqqm0000slrsjhj9jy3h",
      name: "Reintersect",
      slug: "reintersect",
      logo: "reintersect-logo.png",
      stripeCustomerId: "cus_SJJVBgMEnE3QS6",
    },
  });

  // const brunoReMember = await db.member.create({
  //   data: {
  //     organizationId: reintersect.id,
  //     userId: brunoRe.id,
  //     role: "admin",
  //   },
  // });

  await db.member.create({
    data: {
      organizationId: reintersect.id,
      userId: brunoRe.id,
      role: "admin",
    },
  });

  const fabiaMember = await db.member.create({
    data: {
      organizationId: reintersect.id,
      userId: fabia.id,
      subtitle: "CEO / Co-founder",
      role: "admin",
    },
  });

  const evanMember = await db.member.create({
    data: {
      organizationId: reintersect.id,
      userId: evan.id,
      subtitle: "Founding Engineer",
      role: "admin",
    },
  });

  const austinMember = await db.member.create({
    data: {
      organizationId: reintersect.id,
      userId: austin.id,
      subtitle: "Founding Engineer",
      role: "admin",
    },
  });

  const brunoMember = await db.member.create({
    data: {
      organizationId: reintersect.id,
      userId: bruno.id,
      subtitle: "CTO / Co-founder",
      role: "owner",
    },
  });

  await db.team.create({
    data: {
      name: "Bruno Only",
      slug: "bruno-only",
      emoji: "👨‍💻",
      orgId: reintersect.id,
      members: {
        create: {
          memberId: brunoMember.id,
          role: "Owner",
        },
      },
    },
  });

  await db.team.create({
    data: {
      name: "Evan Only",
      slug: "evan-only",
      emoji: "👩‍💻",
      orgId: reintersect.id,
      members: {
        create: {
          memberId: evanMember.id,
          role: "Owner",
        },
      },
    },
  });

  await db.team.create({
    data: {
      name: "Fabia Only",
      slug: "fabia-only",
      emoji: "👩‍💻",
      orgId: reintersect.id,
      members: {
        create: {
          memberId: fabiaMember.id,
          role: "Owner",
        },
      },
    },
  });

  await db.team.create({
    data: {
      name: "Austin Only",
      slug: "austin-only",
      emoji: "👩‍💻",
      orgId: reintersect.id,
      members: {
        create: {
          memberId: austinMember.id,
          role: "Owner",
        },
      },
    },
  });

  await db.team.create({
    data: {
      name: "Frens",
      slug: "frens",
      emoji: "👩‍💻",
      orgId: reintersect.id,
      members: {
        createMany: {
          data: [
            {
              memberId: brunoMember.id,
              role: "Owner",
            },
            {
              memberId: austinMember.id,
              role: "Admin",
            },
          ],
        },
      },
    },
  });

  await db.team.create({
    data: {
      name: "Bruno and Fabia",
      slug: "bruno-and-fabia",
      emoji: "👩‍💻",
      orgId: reintersect.id,
      pinned: {
        createMany: {
          data: [
            {
              name: "Reintersect",
              href: "https://reintersect.com",
              emoji: "👺",
            },
            {
              name: "Google",
              href: "https://google.com",
            },
          ],
        },
      },
      members: {
        createMany: {
          data: [
            {
              memberId: brunoMember.id,
              role: "Owner",
            },
            {
              memberId: fabiaMember.id,
              role: "Admin",
            },
            {
              memberId: evanMember.id,
              role: "Admin",
            },
          ],
        },
      },
    },
  });
}
