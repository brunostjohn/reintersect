import type { PrismaClient } from "../generatedClient/client";
import { createId } from "@paralleldrive/cuid2";

export const BRUNO_USER_ID = "cmao5r0yt0000sldml15grfup";
export const BRUNO_RE_USER_ID = "cmao46f7y0000slj3wzgzqbb3";
export const FABIA_USER_ID = "cip2h67zdjue6z1hpm229ilo";
export const AUSTIN_USER_ID = "cmao5w8gb0000slryuzgzh5fi";

export const REINTERSECT_ORG_ID = "cmanzrqqm0000slrsjhj9jy3h";

export const BRUNO_MEMBER_ID = "cmao46f7y0000slj3wzgzqbb2";
export const BRUNO_RE_MEMBER_ID = "cmao46f7y0000slj3wzgzqbb4";
export const FABIA_MEMBER_ID = "g3fqi8eda9sbsg1jd437idum";
export const AUSTIN_MEMBER_ID = "cmao5w8gb0000slryuzgzh5fz";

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
        image: "testprofile.jpg",
        name: `Test User ${i}`,
        firstName: "Test",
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
      id: BRUNO_USER_ID,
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
      id: FABIA_USER_ID,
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
      id: BRUNO_RE_USER_ID,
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
      id: AUSTIN_USER_ID,
      name: "Austin Powers",
      email: "t3hnoobcentral@gmail.com",
      emailVerified: true,
      image: "evanprofile.jpg",
      firstName: "Austin",
      lastName: "Powers",
    },
  });

  await db.member.create({
    data: {
      id: BRUNO_RE_MEMBER_ID,
      organizationId: reintersect.id,
      userId: brunoRe.id,
      role: "admin",
    },
  });

  const fabiaMember = await db.member.create({
    data: {
      id: FABIA_MEMBER_ID,
      organizationId: reintersect.id,
      userId: fabia.id,
      subtitle: "CEO / Co-founder",
      role: "member",
    },
  });

  const austinMember = await db.member.create({
    data: {
      id: AUSTIN_MEMBER_ID,
      organizationId: reintersect.id,
      userId: austin.id,
      subtitle: "Founding Engineer",
      role: "admin",
    },
  });

  const brunoMember = await db.member.create({
    data: {
      id: BRUNO_MEMBER_ID,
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
              id: "bf-team-bruno",
              role: "Owner",
            },
            {
              memberId: fabiaMember.id,
              id: "bf-team-fabia",
              role: "Member",
            },
            {
              memberId: austinMember.id,
              id: "bf-team-austin",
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

  // Create a post in Bruno and Fabia's team with 200 comments
  const brunoFabiaPostId = createId();
  const baseTime = new Date("2026-01-15T10:00:00.000Z");

  await db.teamMessageBoardPost.create({
    data: {
      id: brunoFabiaPostId,
      title: {
        type: "doc",
        content: [
          {
            type: "paragraph",
            content: [{ type: "text", text: "Chungus Discussion Thread" }],
          },
        ],
      },
      content: {
        type: "doc",
        content: [
          {
            type: "paragraph",
            content: [
              {
                type: "text",
                text: "This is a discussion thread with many many many comments.",
              },
            ],
          },
        ],
      },
      teamId: BRUNO_AND_FABIA_TEAM_ID,
      authorId: brunoMember.id,
      createdAt: baseTime,
    },
  });

  // Simple seeded PRNG for deterministic but visually random distribution
  const seededRandom = (seed: number) => {
    const x = Math.sin(seed * 9999) * 10_000;
    return x - Math.floor(x);
  };

  const authors = [brunoMember.id, fabiaMember.id, austinMember.id];
  const commentIds: string[] = [];
  let cumulativeTime = 0;

  for (let i = 0; i < 200; i++) {
    const commentId = createId();
    // Random delay between 3 seconds (3000ms) and 1 hour (3600000ms)
    const delay = 3000 + Math.floor(seededRandom(i * 31 + 1000) * (3_600_000 - 3000));
    cumulativeTime += delay;
    const commentTime = new Date(baseTime.getTime() + cumulativeTime);
    const authorIndex = Math.floor(seededRandom(i * 3 + 1) * authors.length);

    // Determine if this comment should be a reply (deterministic random ~40% chance after first 5 comments)
    let repliesToId: string | null = null;
    if (i >= 5 && seededRandom(i * 7 + 2) < 0.4) {
      // Pick a random previous comment to reply to (biased towards more recent comments)
      const replyRandom = seededRandom(i * 11 + 3);
      // Use exponential distribution to favor more recent comments
      const replyIndex = Math.floor(replyRandom ** 2 * commentIds.length);
      repliesToId = commentIds[Math.min(replyIndex, commentIds.length - 1)];
    }

    await db.teamMessageBoardPostComment.create({
      data: {
        id: commentId,
        content: {
          type: "doc",
          content: [
            {
              type: "paragraph",
              content: [
                {
                  type: "text",
                  text: repliesToId
                    ? `Reply comment #${i + 1} - responding to an earlier point in the discussion.`
                    : `Top-level comment #${i + 1} - adding a new thought to the discussion.`,
                },
              ],
            },
          ],
        },
        postId: brunoFabiaPostId,
        authorId: authors[authorIndex],
        createdAt: commentTime,
        updatedAt: commentTime,
        repliesToId,
      },
    });

    commentIds.push(commentId);
  }

  // Add random reactions to comments (at least 300, skipping duplicates)
  const teamMemberIds = ["bf-team-bruno", "bf-team-fabia", "bf-team-austin"];
  const emojis = [
    "👍",
    "❤️",
    "🎉",
    "😂",
    "🤔",
    "👀",
    "🔥",
    "💯",
    "✨",
    "🙌",
    "👎",
    "😍",
    "🚀",
    "💪",
    "👏",
    "🙏",
    "😱",
    "🤯",
    "💀",
    "😭",
    "🥳",
    "🤝",
    "💡",
    "⚡",
    "🌟",
    "🎯",
    "✅",
    "❌",
    "💬",
    "📌",
  ];

  // Track used combinations: "teamMemberId:emoji:commentId"
  const usedCommentReactions = new Set<string>();
  let commentReactionCount = 0;
  let seed = 0;

  while (commentReactionCount < 300) {
    // Deterministically pick a comment to react to
    const commentIndex = Math.floor(seededRandom(seed * 13 + 100) * commentIds.length);
    const commentId = commentIds[commentIndex];

    // Deterministically pick who reacts
    const teamMemberIndex = Math.floor(seededRandom(seed * 17 + 200) * teamMemberIds.length);
    const teamMemberId = teamMemberIds[teamMemberIndex];

    // Deterministically pick an emoji
    const emojiIndex = Math.floor(seededRandom(seed * 19 + 300) * emojis.length);
    const emoji = emojis[emojiIndex];

    const key = `${teamMemberId}:${emoji}:${commentId}`;
    seed++;

    if (usedCommentReactions.has(key)) {
      continue; // Skip duplicate
    }
    usedCommentReactions.add(key);

    await db.teamMessageBoardPostCommentReaction.create({
      data: {
        id: createId(),
        createdByTeamMemberId: teamMemberId,
        commentId,
        emoji,
      },
    });
    commentReactionCount++;
  }

  // Add reactions to the post itself (at least 30, skipping duplicates)
  // Max possible: 3 team members * 10 emojis = 30
  const usedPostReactions = new Set<string>();
  let postReactionCount = 0;
  seed = 0;

  while (postReactionCount < 30 && usedPostReactions.size < teamMemberIds.length * emojis.length) {
    const teamMemberIndex = Math.floor(seededRandom(seed * 23 + 400) * teamMemberIds.length);
    const teamMemberId = teamMemberIds[teamMemberIndex];

    const emojiIndex = Math.floor(seededRandom(seed * 29 + 500) * emojis.length);
    const emoji = emojis[emojiIndex];

    const key = `${teamMemberId}:${emoji}`;
    seed++;

    if (usedPostReactions.has(key)) {
      continue; // Skip duplicate
    }
    usedPostReactions.add(key);

    await db.teamMessageBoardPostReaction.create({
      data: {
        id: createId(),
        createdByTeamMemberId: teamMemberId,
        postId: brunoFabiaPostId,
        emoji,
      },
    });
    postReactionCount++;
  }

  // Notifications for austinMember
  await db.notification.createMany({
    data: [
      {
        id: createId(),
        memberId: austinMember.id,
        subject: "New post in Bruno and Fabia",
        body: 'Bruno posted "Chungus Discussion Thread" in Bruno and Fabia.',
        notificationType: "new-circle-post",
        avatar: "brunoprofile.jpg",
        redirectUrl: `/teams/${BRUNO_AND_FABIA_TEAM_ID}/posts/${brunoFabiaPostId}`,
        data: { postId: brunoFabiaPostId, teamId: BRUNO_AND_FABIA_TEAM_ID },
        tags: ["post"],
      },
      {
        id: createId(),
        memberId: austinMember.id,
        subject: "Fabia mentioned you",
        body: 'Fabia mentioned you in a comment on "Chungus Discussion Thread".',
        notificationType: "mention",
        avatar: "fabiaprofile.jpg",
        redirectUrl: `/teams/${BRUNO_AND_FABIA_TEAM_ID}/posts/${brunoFabiaPostId}`,
        data: { postId: brunoFabiaPostId, teamId: BRUNO_AND_FABIA_TEAM_ID },
        tags: ["mention"],
        isRead: true,
      },
      {
        id: createId(),
        memberId: austinMember.id,
        subject: "You were added to Frens",
        body: "Bruno added you to the Frens team.",
        notificationType: "added-to-circle",
        avatar: "brunoprofile.jpg",
        redirectUrl: `/teams/${FRENS_TEAM_ID}`,
        data: { teamId: FRENS_TEAM_ID },
        tags: ["team"],
      },
    ],
  });
};
