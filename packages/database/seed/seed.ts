import type { PrismaClient } from "@/generatedClient/client";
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
export const AUSTIN_FORMATTED_POST_ID = "x9u6f0a1b2c3d4e5f6g7h8i9";
export const AUSTIN_FAKE_FILE_ID = "y9u6f0a1b2c3d4e5f6g7h8i9";
export const AUSTIN_PLACEHOLDER_IMAGE_ID = "z9u6f0a1b2c3d4e5f6g7h8i9";

export const testPostId = (number: number) => `cmdofvr28000rslkayemretc8-${number}`;

export const seed = async (db: PrismaClient) => {
  const reintersect = await db.organization.create({
    data: {
      id: "cmanzrqqm0000slrsjhj9jy3h",
      name: "Reintersect",
      slug: "reintersect",
      logo: "reintersect-logo.png",
      stripeCustomerId: "cus_U5l4PQQo3O4RJi",
    },
  });

  const sub = await db.subscription.create({
    data: {
      plan: "cartographer",
      referenceId: reintersect.id,
      stripeCustomerId: "cus_U5l4PQQo3O4RJi",
      stripeSubscriptionId: "sub_1T7ZYNPLC7mIb9M0jnwY60nb",
      status: "active",
      periodStart: new Date("2026-01-18T00:00:00.000Z"),
      periodEnd: new Date("2026-02-18T00:00:00.000Z"),
      cancelAtPeriodEnd: false,
      seats: 4,
    },
  });

  const testUserIds = Array.from({ length: 12 }, () => createId());
  await db.user.createMany({
    data: testUserIds.map((id, idx) => ({
      id,
      email: `user${12 - idx}@reintersect.com`,
      emailVerified: true,
      name: `Test User ${12 - idx}`,
      firstName: "Test",
      lastName: `User ${12 - idx}`,
    })),
  });
  await db.member.createMany({
    data: testUserIds.map((userId) => ({
      organizationId: reintersect.id,
      userId,
      role: "member",
    })),
  });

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
      email: "austin@reintersect.com",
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
      visibility: "private",
      orgId: reintersect.id,
      teamMembers: {
        create: {
          memberId: brunoMember.id,
          role: "owner",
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
      visibility: "private",
      orgId: reintersect.id,
      teamMembers: {
        create: {
          memberId: fabiaMember.id,
          role: "owner",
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
      visibility: "private",
      orgId: reintersect.id,
      teamMembers: {
        create: {
          memberId: austinMember.id,
          role: "owner",
        },
      },
    },
  });

  await db.fileUpload.create({
    data: {
      id: AUSTIN_FAKE_FILE_ID,
      fileName: "formatted-blocks-brief.pdf",
      mimeType: "application/pdf",
      fileSize: 245_760,
      memberId: austinMember.id,
      uploadLocation: "Post",
      locationId: AUSTIN_FORMATTED_POST_ID,
      bucket: "seed-fixtures",
      objectUrl: "https://placehold.co/formatted-blocks-brief.pdf",
      status: "Uploaded",
    },
  });

  await db.teamMessageBoardPost.create({
    data: {
      id: AUSTIN_FORMATTED_POST_ID,
      title: {
        type: "doc",
        content: [
          {
            type: "paragraph",
            content: [{ type: "text", text: "Formatted block examples" }],
          },
        ],
      },
      content: {
        type: "doc",
        content: [
          {
            type: "heading",
            attrs: { level: 1 },
            content: [{ type: "text", text: "Formatted content playground" }],
          },
          {
            type: "paragraph",
            content: [
              { type: "text", text: "This seeded post exercises " },
              { type: "text", marks: [{ type: "bold" }], text: "bold" },
              { type: "text", text: ", " },
              { type: "text", marks: [{ type: "italic" }], text: "italic" },
              { type: "text", text: ", " },
              { type: "text", marks: [{ type: "strike" }], text: "strike" },
              { type: "text", text: ", " },
              { type: "text", marks: [{ type: "code" }], text: "inline code" },
              { type: "text", text: ", and " },
              {
                type: "text",
                marks: [
                  { type: "link", attrs: { href: "https://reintersect.com", target: "_blank" } },
                ],
                text: "links",
              },
              { type: "text", text: "." },
            ],
          },
          {
            type: "heading",
            attrs: { level: 2 },
            content: [{ type: "text", text: "Lists" }],
          },
          {
            type: "bulletList",
            content: [
              {
                type: "listItem",
                content: [{ type: "paragraph", content: [{ type: "text", text: "First bullet" }] }],
              },
              {
                type: "listItem",
                content: [
                  { type: "paragraph", content: [{ type: "text", text: "Second bullet" }] },
                ],
              },
            ],
          },
          {
            type: "orderedList",
            attrs: { start: 1 },
            content: [
              {
                type: "listItem",
                content: [
                  { type: "paragraph", content: [{ type: "text", text: "First numbered item" }] },
                ],
              },
              {
                type: "listItem",
                content: [
                  { type: "paragraph", content: [{ type: "text", text: "Second numbered item" }] },
                ],
              },
            ],
          },
          {
            type: "blockquote",
            content: [
              {
                type: "paragraph",
                content: [{ type: "text", text: "A blockquote for testing quote styling." }],
              },
            ],
          },
          {
            type: "codeBlock",
            attrs: { language: "typescript" },
            content: [
              {
                type: "text",
                text: "const formatted = true;\nconsole.log({ formatted });",
              },
            ],
          },
          {
            type: "image",
            attrs: {
              id: AUSTIN_PLACEHOLDER_IMAGE_ID,
              src: "https://picsum.photos/id/237/1200/675",
              alt: "A seeded example image",
              title: "seeded-picsum-image.jpg",
              width: 1200,
              height: 675,
              blurhash: null,
            },
          },
          {
            type: "file",
            attrs: {
              id: AUSTIN_FAKE_FILE_ID,
              title: "formatted-blocks-brief.pdf",
              type: "application/pdf",
              size: 245_760,
            },
          },
        ],
      },
      teamId: AUSTIN_TEAM_ID,
      authorId: austinMember.id,
      createdAt: new Date("2026-01-15T09:00:00.000Z"),
    },
  });

  await db.team.create({
    data: {
      name: "Frens",
      slug: "frens",
      emoji: "👩‍💻",
      id: "cmdofvr28000rslkayemretc8",
      visibility: "private",
      orgId: reintersect.id,
      teamMembers: {
        createMany: {
          data: [
            {
              memberId: brunoMember.id,
              role: "owner",
            },
            {
              memberId: austinMember.id,
              role: "admin",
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
      visibility: "private",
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
              role: "owner",
            },
            {
              memberId: fabiaMember.id,
              id: "bf-team-fabia",
              role: "member",
            },
            {
              memberId: austinMember.id,
              id: "bf-team-austin",
              role: "admin",
            },
          ],
        },
      },
    },
  });

  await db.teamMessageBoardPost.createMany({
    data: Array.from({ length: 200 }, (_, number) => ({
      id: `cmdofvr28000rslkayemretc8-${number}`,
      title: {
        type: "doc",
        content: [
          {
            type: "paragraph",
            content: [{ type: "text", text: `Test Post ${number + 1}` }],
          },
        ],
      },
      content: {
        type: "doc",
        content: [
          {
            type: "paragraph",
            content: [{ type: "text", text: `This is a test post ${number + 1}` }],
          },
        ],
      },
      teamId: FRENS_TEAM_ID,
      authorId: brunoMember.id,
      createdAt: new Date(Date.now() + number * 1000),
    })),
  });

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
      commentCount: 200,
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

  const commentData = [];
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

    commentData.push({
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
    });

    commentIds.push(commentId);
  }

  await db.teamMessageBoardPostComment.createMany({ data: commentData });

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
  const commentReactionData = [];
  let seed = 0;

  while (commentReactionData.length < 300) {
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
      continue;
    }
    usedCommentReactions.add(key);

    const commentReactionTime: Date = new Date(
      commentData[commentIndex]!.createdAt.getTime() + (commentReactionData.length + 1) * 1000,
    );

    commentReactionData.push({
      id: createId(),
      createdAt: commentReactionTime,
      updatedAt: commentReactionTime,
      createdByTeamMemberId: teamMemberId,
      commentId,
      emoji,
    });
  }

  await db.teamMessageBoardPostCommentReaction.createMany({ data: commentReactionData });

  // Add reactions to the post itself (at least 30, skipping duplicates)
  // Max possible: 3 team members * 10 emojis = 30
  const usedPostReactions = new Set<string>();
  const postReactionData = [];
  seed = 0;

  while (
    postReactionData.length < 30 &&
    usedPostReactions.size < teamMemberIds.length * emojis.length
  ) {
    const teamMemberIndex = Math.floor(seededRandom(seed * 23 + 400) * teamMemberIds.length);
    const teamMemberId = teamMemberIds[teamMemberIndex];
    const emojiIndex = Math.floor(seededRandom(seed * 29 + 500) * emojis.length);
    const emoji = emojis[emojiIndex];

    const key = `${teamMemberId}:${emoji}`;
    seed++;

    if (usedPostReactions.has(key)) {
      continue;
    }
    usedPostReactions.add(key);

    const postReactionTime: Date = new Date(
      baseTime.getTime() + (postReactionData.length + 1) * 1000,
    );

    postReactionData.push({
      id: createId(),
      createdAt: postReactionTime,
      updatedAt: postReactionTime,
      createdByTeamMemberId: teamMemberId,
      postId: brunoFabiaPostId,
      emoji,
    });
  }

  await db.teamMessageBoardPostReaction.createMany({ data: postReactionData });

  // Create ~1000 DMs between Bruno (brunost.john@icloud.com) and Austin
  const dmBaseTime = new Date("2025-10-01T09:00:00.000Z");
  let dmCumulativeTime = 0;
  let lastMsgFromAustinId: string | null = null;
  let lastMsgFromBrunoId: string | null = null;

  const dmData = [];
  for (let i = 0; i < 1000; i++) {
    const msgId = createId();
    const delay = 30_000 + Math.floor(seededRandom(i * 41 + 5000) * (3_600_000 - 30_000));
    dmCumulativeTime += delay;
    const msgTime = new Date(dmBaseTime.getTime() + dmCumulativeTime);

    const brunoIsSending = seededRandom(i * 13 + 6000) > 0.45;
    const fromId = brunoIsSending ? BRUNO_MEMBER_ID : AUSTIN_MEMBER_ID;
    const toId = brunoIsSending ? AUSTIN_MEMBER_ID : BRUNO_MEMBER_ID;

    dmData.push({
      id: msgId,
      content: {
        type: "doc",
        content: [
          {
            type: "paragraph",
            content: [{ type: "text", text: `Message ${i}` }],
          },
        ],
      },
      fromMemberId: fromId,
      toMemberId: toId,
      createdAt: msgTime,
      updatedAt: msgTime,
    });

    if (brunoIsSending) {
      lastMsgFromBrunoId = msgId;
    } else {
      lastMsgFromAustinId = msgId;
    }
  }

  await db.memberChatMessage.createMany({ data: dmData });

  // Bruno's view: last message he read from Austin
  await db.memberChatConversation.create({
    data: {
      fromMemberId: BRUNO_MEMBER_ID,
      toMemberId: AUSTIN_MEMBER_ID,
      lastReadMessageId: lastMsgFromAustinId,
      unreadCount: 4,
    },
  });

  // Austin's view: last message he read from Bruno
  await db.memberChatConversation.create({
    data: {
      fromMemberId: AUSTIN_MEMBER_ID,
      toMemberId: BRUNO_MEMBER_ID,
      lastReadMessageId: lastMsgFromBrunoId,
      unreadCount: 7,
    },
  });

  // Create ~1000 notifications spread across 30 days for Bruno and Austin
  const notifBaseTime = new Date("2025-11-01T08:00:00.000Z");
  const NOTIF_SPAN_DAYS = 30;

  const notifCircles = [
    { id: FRENS_TEAM_ID, name: "Frens", slug: "frens", emoji: "👩‍💻" },
    {
      id: BRUNO_AND_FABIA_TEAM_ID,
      name: "Bruno and Fabia",
      slug: "bruno-and-fabia",
      emoji: "👩‍💻",
    },
  ];

  const notifPostIds = [brunoFabiaPostId, ...Array.from({ length: 9 }, (_, k) => testPostId(k))];

  const notifActors = [
    { firstName: "Fabia", lastName: "Becaus", memberId: FABIA_MEMBER_ID },
    { firstName: "Bruno", lastName: "St John", memberId: BRUNO_MEMBER_ID },
    { firstName: "Austin", lastName: "Powers", memberId: AUSTIN_MEMBER_ID },
  ];

  const notifTypes = ["new-circle-post", "new-post-reply", "added-to-circle", "new-post-subreply"];
  const notifRecipients = [BRUNO_MEMBER_ID, AUSTIN_MEMBER_ID];

  const notificationData = [];
  for (let i = 0; i < 1000; i++) {
    const recipientId = notifRecipients[i % 2];

    const dayOffset = Math.floor(seededRandom(i * 17 + 8000) * NOTIF_SPAN_DAYS);
    const secOffset = Math.floor(seededRandom(i * 23 + 9000) * 86_400);
    const notifTime = new Date(notifBaseTime.getTime() + dayOffset * 86_400_000 + secOffset * 1000);

    const notifType = notifTypes[Math.floor(seededRandom(i * 37 + 10_000) * notifTypes.length)];
    const circle = notifCircles[Math.floor(seededRandom(i * 43 + 11_000) * notifCircles.length)];
    const postId = notifPostIds[Math.floor(seededRandom(i * 47 + 12_000) * notifPostIds.length)];
    const commentId = commentIds[Math.floor(seededRandom(i * 53 + 13_000) * commentIds.length)];
    const isRead = seededRandom(i * 59 + 14_000) > 0.4;

    const availableActors = notifActors.filter((a) => a.memberId !== recipientId);
    const actor =
      availableActors[Math.floor(seededRandom(i * 61 + 15_000) * availableActors.length)];

    let subject: string;
    let body: string;
    let tags: string[];
    let data: object;
    let redirectUrl: string;
    let deleteKeys: string[];
    let readKeys: string[];

    switch (notifType) {
      case "new-circle-post":
        subject = `New conversation in ${circle.emoji}${circle.name}.`;
        body = `Notification ${i}: new post in ${circle.name}.`;
        tags = ["circles", "posts"];
        deleteKeys = [`team::${circle.id}`, `post::${postId}`];
        readKeys = [`post::${postId}`];
        data = {
          circleId: circle.id,
          circleName: circle.name,
          circleEmoji: circle.emoji,
          postId,
          workflow: "new-circle-post",
          tags,
        };
        redirectUrl = `/circles/${circle.slug}/conversation/${postId}`;
        break;
      case "new-post-reply":
        subject = `${actor.firstName} replied to "Post ${i % 10}".`;
        body = `${actor.firstName}: Notification ${i} reply content.`;
        tags = ["circles", "posts"];
        deleteKeys = [`team::${circle.id}`, `post::${postId}`];
        readKeys = [`post::${postId}`];
        data = {
          circleId: circle.id,
          workflow: "new-post-reply",
          workflowVariant: "single",
          tags,
          postId,
          replyAuthor: {
            firstName: actor.firstName,
            lastName: actor.lastName,
            id: actor.memberId,
          },
        };
        redirectUrl = `/circles/${circle.slug}/conversation/${postId}`;
        break;
      case "added-to-circle":
        subject = `${actor.firstName} added you to ${circle.emoji}${circle.name}.`;
        body = `You've been added to the circle ${circle.name}.`;
        tags = ["circles"];
        deleteKeys = [`team::${circle.id}`, `team::${circle.id}::member::${recipientId}`];
        readKeys = [`team::${circle.id}`];
        data = {
          circleId: circle.id,
          circleName: circle.name,
          circleEmoji: circle.emoji,
          workflow: "added-to-circle",
          tags,
        };
        redirectUrl = `/circles/${circle.slug}`;
        break;
      default: // new-post-subreply
        subject = `${actor.firstName} replied to your comment on "Post ${i % 10}".`;
        body = `Notification ${i}: sub-reply content.`;
        tags = ["circles", "posts"];
        deleteKeys = [`team::${circle.id}`, `post::${postId}`, `reply::${commentId}`];
        readKeys = [`post::${postId}`];
        data = {
          circleId: circle.id,
          workflow: "new-post-subreply",
          workflowVariant: "single",
          tags,
          postId,
          replyAuthor: {
            firstName: actor.firstName,
            lastName: actor.lastName,
            id: actor.memberId,
          },
        };
        redirectUrl = `/circles/${circle.slug}/conversation/${postId}`;
        break;
    }

    notificationData.push({
      id: createId(),
      memberId: recipientId,
      subject,
      body,
      isRead,
      readAt: isRead ? notifTime : null,
      tags,
      deleteKeys,
      readKeys,
      data,
      redirectUrl,
      notificationType: notifType,
      createdAt: notifTime,
      updatedAt: notifTime,
    });
  }

  await db.notification.createMany({ data: notificationData });
};
