import { PrismaClient } from "../generatedClient/client";
import { createId } from "@paralleldrive/cuid2";

export const BRUNO_USER_ID = "cmao5r0yt0000sldml15grfup";
export const FABIA_USER_ID = "cip2h67zdjue6z1hpm229ilo";
export const AUSTIN_USER_ID = "cmao5w8gb0000slryuzgzh5fi";

export const REINTERSECT_ORG_ID = "cmanzrqqm0000slrsjhj9jy3h";

export const BRUNO_MEMBER_ID = "cmao46f7y0000slj3wzgzqbb2";
export const FABIA_MEMBER_ID = "g3fqi8eda9sbsg1jd437idum";
export const AUSTIN_MEMBER_ID = "cmao5w8gb0000slryuzgzh5fi";

export const BRUNO_TEAM_ID = "cmdofvr1g000bslkaqrebubdg";
export const FABIA_TEAM_ID = "cmdofvr1v000jslkanldmtyyl";
export const AUSTIN_TEAM_ID = "cmdofvr21000nslkare6cwx6f";
export const FRENS_TEAM_ID = "cmdofvr28000rslkayemretc8";
export const BRUNO_AND_FABIA_TEAM_ID = "cmdofvr2e000vslkazap3sv8k";

export const testPostId = (number: number) => `cmdofvr28000rslkayemretc8-${number}`;

export const seed = async (db: PrismaClient) => {
  const reintersect = await db.organization.create({
    data: {
      id: "cmanzrqqm0000slrsjhj9jy3h",
      name: "Reintersect",
      slug: "reintersect",
      logo: "reintersect-logo.png",
      stripeCustomerId: "cus_TofBZpCzeyF5mo",
    },
  });

  const sub = await db.subscription.create({
    data: {
      plan: "cartographer",
      referenceId: reintersect.id,
      stripeCustomerId: "cus_TofBZpCzeyF5mo",
      stripeSubscriptionId: "sub_1SrlVuPLC7mIb9M0nZklwWUD",
      status: "active",
      periodStart: new Date("2026-01-18T00:00:00.000Z"),
      periodEnd: new Date("2026-02-18T00:00:00.000Z"),
      cancelAtPeriodEnd: false,
      seats: 4,
    },
  });

  for (let i = 12; i > 0; i--) {
    const testUser = await db.user.create({
      data: {
        id: createId(),
        email: `user${i}@reintersect.com`,
        emailVerified: true,
        image: `testprofile.jpg`,
        name: `Test User ${i}`,
        firstName: `Test`,
        lastName: `User ${i}`,
      },
    });
    await db.member.create({
      data: {
        organizationId: reintersect.id,
        userId: testUser.id,
        role: "member",
      },
    });
  }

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

  const fabia = await db.user.create({
    data: {
      id: "cip2h67zdjue6z1hpm229ilo",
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

  await db.member.create({
    data: {
      organizationId: reintersect.id,
      userId: brunoRe.id,
      role: "admin",
    },
  });

  const fabiaMember = await db.member.create({
    data: {
      id: "g3fqi8eda9sbsg1jd437idum",
      organizationId: reintersect.id,
      userId: fabia.id,
      subtitle: "CEO / Co-founder",
      role: "member",
    },
  });

  const austinMember = await db.member.create({
    data: {
      id: "cmao5w8gb0000slryuzgzh5fi",
      organizationId: reintersect.id,
      userId: austin.id,
      subtitle: "Founding Engineer",
      role: "admin",
    },
  });

  const brunoMember = await db.member.create({
    data: {
      id: "cmao46f7y0000slj3wzgzqbb2",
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
      id: "cmdofvr1g000bslkaqrebubdg",
      emoji: "👨‍💻",
      orgId: reintersect.id,
      teamMembers: {
        create: {
          memberId: brunoMember.id,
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
      id: "cmdofvr1v000jslkanldmtyyl",
      orgId: reintersect.id,
      teamMembers: {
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
      id: "cmdofvr21000nslkare6cwx6f",
      emoji: "👩‍💻",
      orgId: reintersect.id,
      teamMembers: {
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
      id: "cmdofvr28000rslkayemretc8",
      orgId: reintersect.id,
      teamMembers: {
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
      id: "cmdofvr2e000vslkazap3sv8k",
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
      teamMembers: {
        createMany: {
          data: [
            {
              memberId: brunoMember.id,
              id: `cmdofvr28000rslkayemretc8-0-bruno`,
              role: "Owner",
            },
            {
              memberId: fabiaMember.id,
              role: "Member",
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

  for (let number = 0; number < 100; number++) {
    await db.teamMessageBoardPost.create({
      data: {
        id: `cmdofvr28000rslkayemretc8-${number}`,
        title: {
          type: "doc",
          content: [
            {
              type: "paragraph",
              content: [{ type: "text", text: `Test Post ${number}` }],
            },
          ],
        },
        content: {
          type: "doc",
          content: [
            {
              type: "paragraph",
              content: [{ type: "text", text: `This is a test post ${number}` }],
            },
          ],
        },
        teamId: FRENS_TEAM_ID,
        authorId: brunoMember.id,
      },
    });
  }
};
