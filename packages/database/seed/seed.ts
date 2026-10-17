import type { Prisma, PrismaClient } from "@reintersect/database/generatedClient";
import { createId } from "@paralleldrive/cuid2";
import {
  PENDING_CHOICE_CONVERSATION_ID,
  PENDING_CONNECT_CONVERSATION_ID,
} from "@reintersect/database/agentFixtures";
import {
  materializeConversationCounts,
  materializePostEvents,
  materializeTeamFeedEvents,
} from "@reintersect/database/events";
import { seedAgentConversations } from "./agents";
import { seedConversationFixtures, textDocument } from "./conversations";
import {
  ALL_HANDS_ADMIN_TEAM_MEMBER_ID,
  ALL_HANDS_BOOKMARK_FOLDER_ID,
  ALL_HANDS_BOOKMARK_TOOLS_FOLDER_ID,
  ALL_HANDS_CIRCLE_MEMORY_ID,
  ALL_HANDS_DISCUSSION_POST_ID,
  ALL_HANDS_LAUNCH_RETRO_POST_ID,
  ALL_HANDS_MEMBER_TEAM_MEMBER_ID,
  ALL_HANDS_MEMORY_PROFILE_ID,
  ALL_HANDS_MENTION_VISUAL_COMMENT_ID,
  ALL_HANDS_OWNER_TEAM_MEMBER_ID,
  ALL_HANDS_TEAM_ID,
  AUSTIN_FAKE_FILE_ID,
  AUSTIN_FORMATTED_POST_ID,
  AUSTIN_MEMBER_ID,
  AUSTIN_PLACEHOLDER_IMAGE_ID,
  AUSTIN_TEAM_ID,
  AUSTIN_TYPOGRAPHY_POST_ID,
  AUSTIN_USER_ID,
  BRUNO_MEMBER_ID,
  BRUNO_MEMORY_ID,
  BRUNO_MEMORY_PROFILE_ID,
  BRUNO_RE_MEMBER_ID,
  BRUNO_RE_USER_ID,
  BRUNO_USER_ID,
  DECISION_DEMO_ACTIVATION_REPLY_ID,
  DECISION_DEMO_LET_IT_RIDE_REPLY_ID,
  DECISION_DEMO_POST_ID,
  DECISION_DEMO_PUSHBACK_REPLY_ID,
  FABIA_MEMBER_ID,
  FABIA_ONLY_MENTION_VISUAL_POST_ID,
  FABIA_TEAM_ID,
  FABIA_USER_ID,
  FORGOTTEN_MEMORY_ID,
  FRENS_BOOKMARK_FOLDER_ID,
  FRENS_TEAM_ID,
  REINTERSECT_WORKSPACE_MEMORY_ID,
  REINTERSECT_WORKSPACE_MEMORY_PROFILE_ID,
  SANDBOX_ORG_ID,
  SUPERSEDED_MEMORY_ID,
  SUPERSEDING_MEMORY_ID,
  testPostId,
} from "./ids";
import {
  formattedBlocksContent,
  formattedBlocksTitle,
  longFormTypographyContent,
  longFormTypographyTitle,
} from "./tiptapFixtures";

export * from "./conversations";
export * from "./ids";

const defaultTeamMemberNotificationPreferences = {
  notificationMode: "all" as const,
};

const requiredSeedValue = <T>(value: T | null | undefined, label: string): T => {
  if (value === null || value === undefined) {
    throw new Error(`Missing required seed fixture: ${label}`);
  }
  return value;
};

const MEMORY_BASE_MS = Date.UTC(2026, 1, 1, 9);
const MEMORY_STEP_MS = 60_000;

const CHOICE_MEMORY_SOURCE = {
  conversationId: PENDING_CHOICE_CONVERSATION_ID,
  userMessageId: "ltkspendchoiceu1",
};

const CONNECT_MEMORY_SOURCE = {
  conversationId: PENDING_CONNECT_CONVERSATION_ID,
  userMessageId: "ltkspendconnectu1",
};

interface SeedMemorySource {
  conversationId: string;
  userMessageId: string;
}

type SeedMemoryRow = Prisma.AgentMemoryCreateManyInput & { id: string };

interface SeedMemoryFixture {
  memory: SeedMemoryRow;
  source: SeedMemorySource;
}

const seedAgentMemories = async (db: PrismaClient, organizationId: string) => {
  const supersededAt = new Date(MEMORY_BASE_MS + 6 * MEMORY_STEP_MS);
  const forgottenAt = new Date(MEMORY_BASE_MS + 7 * MEMORY_STEP_MS);
  const memberScopeKey = `member:${BRUNO_MEMBER_ID}`;

  const fixtures: SeedMemoryFixture[] = [
    {
      memory: {
        id: SUPERSEDING_MEMORY_ID,
        organizationId,
        scopeKind: "member",
        scopeKey: memberScopeKey,
        memberId: BRUNO_MEMBER_ID,
        kind: "profile",
        text: "Bruno leads the design system work.",
        contentHash: "9f2c41d7e0b84a6c15d3078bafe29c40",
        aboutMemberId: BRUNO_MEMBER_ID,
        extractionVersion: "seed",
      },
      source: CHOICE_MEMORY_SOURCE,
    },
    {
      memory: {
        id: SUPERSEDED_MEMORY_ID,
        organizationId,
        scopeKind: "member",
        scopeKey: memberScopeKey,
        memberId: BRUNO_MEMBER_ID,
        kind: "profile",
        text: "Bruno leads the mobile app work.",
        contentHash: "1a7b5c93de204f8891ce6b02473ad518",
        aboutMemberId: BRUNO_MEMBER_ID,
        supersededAt,
        supersededById: SUPERSEDING_MEMORY_ID,
        extractionVersion: "seed",
      },
      source: CHOICE_MEMORY_SOURCE,
    },
    {
      memory: {
        id: BRUNO_MEMORY_ID,
        organizationId,
        scopeKind: "member",
        scopeKey: memberScopeKey,
        memberId: BRUNO_MEMBER_ID,
        kind: "preference",
        text: "Bruno wants short answers with the code first.",
        contentHash: "c04e8b1f6a3d47529e0bd8137fa2c661",
        extractionVersion: "seed",
      },
      source: CHOICE_MEMORY_SOURCE,
    },
    {
      memory: {
        id: FORGOTTEN_MEMORY_ID,
        organizationId,
        scopeKind: "member",
        scopeKey: memberScopeKey,
        memberId: BRUNO_MEMBER_ID,
        kind: "personal",
        text: "Bruno is moving flat this month.",
        contentHash: "72d9f0a4c1b5486ea3178c90db5e2f37",
        forgottenAt,
        forgottenByMemberId: BRUNO_MEMBER_ID,
        forgottenReason: "Asked the agent to forget it.",
        extractionVersion: "seed",
      },
      source: CONNECT_MEMORY_SOURCE,
    },
    {
      memory: {
        id: ALL_HANDS_CIRCLE_MEMORY_ID,
        organizationId,
        scopeKind: "circle",
        scopeKey: `circle:${ALL_HANDS_TEAM_ID}`,
        teamId: ALL_HANDS_TEAM_ID,
        kind: "knowledge",
        text: "All Hands runs a launch retrospective after every release.",
        contentHash: "5b18ce7f20a94d3caf6e0b74129d8a53",
        extractionVersion: "seed",
      },
      source: CONNECT_MEMORY_SOURCE,
    },
    {
      memory: {
        id: REINTERSECT_WORKSPACE_MEMORY_ID,
        organizationId,
        scopeKind: "workspace",
        scopeKey: `workspace:${organizationId}`,
        kind: "knowledge",
        text: "The workspace calls its sync engine Zero.",
        contentHash: "e6a3417d0c9b425f81de2703bc94f5a8",
        extractionVersion: "seed",
      },
      source: CONNECT_MEMORY_SOURCE,
    },
  ];

  await db.agentMemory.createMany({
    data: fixtures.map(({ memory }, index) => {
      const recordedAt = new Date(MEMORY_BASE_MS + index * MEMORY_STEP_MS);

      return { ...memory, createdAt: recordedAt, updatedAt: recordedAt };
    }),
  });

  await db.agentMemoryProvenance.createMany({
    data: fixtures.map(({ memory, source }, index) => {
      const observedAt = new Date(MEMORY_BASE_MS + index * MEMORY_STEP_MS);

      return {
        id: createId(),
        memoryId: memory.id,
        sourceKind: "agentConversation" as const,
        sourceKey: `agentConversation:${source.conversationId}:user:${source.userMessageId}`,
        authorMemberId: BRUNO_MEMBER_ID,
        conversationId: source.conversationId,
        userMessageId: source.userMessageId,
        observedAt,
        createdAt: observedAt,
      };
    }),
  });

  const summarizedAt = new Date(MEMORY_BASE_MS + fixtures.length * MEMORY_STEP_MS);
  const profileTimestamps = {
    summaryVersion: "seed",
    factsRevision: fixtures.length,
    summarizedRevision: fixtures.length,
    summarizedAt,
    createdAt: new Date(MEMORY_BASE_MS),
    updatedAt: summarizedAt,
  };

  await db.agentMemoryScopeProfile.createMany({
    data: [
      {
        ...profileTimestamps,
        id: BRUNO_MEMORY_PROFILE_ID,
        organizationId,
        scopeKind: "member",
        scopeKey: memberScopeKey,
        memberId: BRUNO_MEMBER_ID,
        summary:
          "Bruno builds Reintersect, leads the design system work, and wants short answers with the code first.",
        summaryKind: "fallback",
      },
      {
        ...profileTimestamps,
        id: ALL_HANDS_MEMORY_PROFILE_ID,
        organizationId,
        scopeKind: "circle",
        scopeKey: `circle:${ALL_HANDS_TEAM_ID}`,
        teamId: ALL_HANDS_TEAM_ID,
        summary:
          "All Hands runs the launch. The circle holds a retrospective after every release and keeps the release checklist with it.",
        summaryKind: "model",
      },
      {
        ...profileTimestamps,
        id: REINTERSECT_WORKSPACE_MEMORY_PROFILE_ID,
        organizationId,
        scopeKind: "workspace",
        scopeKey: `workspace:${organizationId}`,
        summary:
          "Reintersect builds a workspace where people and agents share the same conversations. The team calls its sync engine Zero and starts the local stack with pnpm stack.",
        summaryKind: "model",
      },
    ],
  });
};

const teamCreatedWithHead = (createdAt: Date) => ({ createdAt, head: { create: { createdAt } } });

export const seed = async (db: PrismaClient) => {
  const sandbox = await db.organization.create({
    data: {
      id: SANDBOX_ORG_ID,
      name: "Sandbox",
      slug: "sandbox",
      stripeCustomerId: "cus_dev_sandbox",
    },
  });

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
      periodStart: new Date(Date.now() - 7 * 24 * 60 * 60 * 1000),
      periodEnd: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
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
  const testMembers = await db.member.createManyAndReturn({
    data: testUserIds.map((userId) => ({
      organizationId: reintersect.id,
      userId,
      role: "member",
    })),
  });
  await db.actor.createMany({
    data: testMembers.map((member) => ({
      id: member.id,
      kind: "member",
      memberId: member.id,
      createdAt: member.createdAt,
    })),
    skipDuplicates: true,
  });

  const bruno = await db.user.create({
    data: {
      id: BRUNO_USER_ID,
      name: "Bruno St John",
      email: "brunost.john@icloud.com",
      emailVerified: true,
      firstName: "Bruno",
      lastName: "St John",
    },
  });

  const fabia = await db.user.create({
    data: {
      id: FABIA_USER_ID,
      name: "Fabia Becaus",
      email: "fabia@reintersect.com",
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
      firstName: "Austin",
      lastName: "Powers",
    },
  });

  const brunoReMember = await db.member.create({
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
  await db.actor.createMany({
    data: [brunoReMember, fabiaMember, austinMember, brunoMember].map((member) => ({
      id: member.id,
      kind: "member",
      memberId: member.id,
      createdAt: member.createdAt,
    })),
    skipDuplicates: true,
  });

  await db.subscription.create({
    data: {
      plan: "cartographer",
      referenceId: sandbox.id,
      stripeCustomerId: "cus_dev_sandbox",
      stripeSubscriptionId: "sub_dev_sandbox",
      status: "active",
      periodStart: new Date("2026-01-18T00:00:00.000Z"),
      periodEnd: new Date("2027-01-18T00:00:00.000Z"),
      cancelAtPeriodEnd: false,
      seats: testUserIds.length + 4,
    },
  });

  const sandboxMembers = await db.member.createManyAndReturn({
    data: [...testUserIds, bruno.id, brunoRe.id, fabia.id, austin.id].map((userId) => ({
      organizationId: sandbox.id,
      userId,
      role: userId === bruno.id ? "owner" : "member",
    })),
  });
  await db.actor.createMany({
    data: sandboxMembers.map((member) => ({
      id: member.id,
      kind: "member",
      memberId: member.id,
      createdAt: member.createdAt,
    })),
    skipDuplicates: true,
  });

  await db.notification.createMany({
    data: sandboxMembers.map((member) => ({
      id: `sandbox-unread-${member.id}`,
      memberId: member.id,
      subject: "Welcome to your Sandbox",
      body: "This unread notification makes cross-workspace badge testing available immediately.",
      deliveredAt: [],
      tags: ["development"],
      deleteKeys: [],
      readKeys: [],
      data: { seeded: true },
      redirectUrl: "/",
      notificationType: "development-seed",
    })),
  });

  await db.team.create({
    data: {
      name: "Bruno Only",
      slug: "bruno-only",
      id: "cmdofvr1g000bslkaqrebubdg",
      emoji: "👨‍💻",
      visibility: "private",
      orgId: reintersect.id,
      ...teamCreatedWithHead(new Date()),
      bookmarks: {
        create: {
          kind: "link",
          name: "Scratchpad",
          href: "https://www.notion.so",
          emoji: "📝",
          position: "a0",
          addedByMemberId: BRUNO_MEMBER_ID,
        },
      },
      teamMembers: {
        create: {
          ...defaultTeamMemberNotificationPreferences,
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
      ...teamCreatedWithHead(new Date()),
      teamMembers: {
        create: {
          ...defaultTeamMemberNotificationPreferences,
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
      ...teamCreatedWithHead(new Date()),
      teamMembers: {
        create: {
          ...defaultTeamMemberNotificationPreferences,
          memberId: austinMember.id,
          role: "owner",
        },
      },
    },
  });

  await db.team.create({
    data: {
      name: "All Hands",
      slug: "all-hands",
      emoji: "👩‍💻",
      visibility: "private",
      orgId: reintersect.id,
      id: ALL_HANDS_TEAM_ID,
      ...teamCreatedWithHead(new Date()),
      bookmarks: {
        createMany: {
          data: [
            {
              kind: "link",
              name: "Reintersect",
              href: "https://reintersect.com",
              emoji: "👺",
              position: "a0",
              addedByMemberId: BRUNO_MEMBER_ID,
            },
            {
              kind: "link",
              name: "Google",
              href: "https://google.com",
              position: "a1",
              addedByMemberId: BRUNO_MEMBER_ID,
            },
            {
              id: ALL_HANDS_BOOKMARK_FOLDER_ID,
              kind: "folder",
              name: "Team docs",
              position: "a2",
              addedByMemberId: BRUNO_MEMBER_ID,
            },
            {
              kind: "link",
              parentId: ALL_HANDS_BOOKMARK_FOLDER_ID,
              name: "Handbook",
              href: "https://reintersect.com/docs",
              position: "a0",
              addedByMemberId: BRUNO_MEMBER_ID,
            },
            {
              kind: "link",
              parentId: ALL_HANDS_BOOKMARK_FOLDER_ID,
              name: "Onboarding checklist",
              href: "https://www.notion.so",
              emoji: "📋",
              position: "a1",
              addedByMemberId: BRUNO_MEMBER_ID,
            },
            {
              kind: "link",
              parentId: ALL_HANDS_BOOKMARK_FOLDER_ID,
              name: "Brand guide",
              href: "https://www.figma.com",
              emoji: "🎨",
              position: "a2",
              addedByMemberId: BRUNO_MEMBER_ID,
            },
            {
              id: ALL_HANDS_BOOKMARK_TOOLS_FOLDER_ID,
              kind: "folder",
              name: "Tools",
              emoji: "🧰",
              position: "a3",
              addedByMemberId: BRUNO_MEMBER_ID,
            },
            {
              kind: "link",
              parentId: ALL_HANDS_BOOKMARK_TOOLS_FOLDER_ID,
              name: "GitHub",
              href: "https://github.com",
              position: "a0",
              addedByMemberId: BRUNO_MEMBER_ID,
            },
            {
              kind: "link",
              parentId: ALL_HANDS_BOOKMARK_TOOLS_FOLDER_ID,
              name: "Linear",
              href: "https://linear.app",
              position: "a1",
              addedByMemberId: BRUNO_MEMBER_ID,
            },
            {
              kind: "link",
              parentId: ALL_HANDS_BOOKMARK_TOOLS_FOLDER_ID,
              name: "PostHog",
              href: "https://posthog.com",
              position: "a2",
              addedByMemberId: BRUNO_MEMBER_ID,
            },
            {
              kind: "link",
              name: "Status page",
              href: "https://status.reintersect.com",
              emoji: "🚦",
              position: "a4",
              addedByMemberId: BRUNO_MEMBER_ID,
            },
            {
              kind: "link",
              name: "Weekly metrics",
              href: "https://eu.posthog.com",
              emoji: "📈",
              position: "a5",
              addedByMemberId: BRUNO_MEMBER_ID,
            },
          ],
        },
      },
      teamMembers: {
        createMany: {
          data: [
            {
              ...defaultTeamMemberNotificationPreferences,
              memberId: brunoMember.id,
              id: ALL_HANDS_OWNER_TEAM_MEMBER_ID,
              role: "owner",
            },
            {
              ...defaultTeamMemberNotificationPreferences,
              memberId: fabiaMember.id,
              id: ALL_HANDS_MEMBER_TEAM_MEMBER_ID,
              role: "member",
            },
            {
              ...defaultTeamMemberNotificationPreferences,
              memberId: austinMember.id,
              id: ALL_HANDS_ADMIN_TEAM_MEMBER_ID,
              role: "admin",
            },
          ],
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
      title: formattedBlocksTitle,
      content: formattedBlocksContent({
        fileId: AUSTIN_FAKE_FILE_ID,
        imageId: AUSTIN_PLACEHOLDER_IMAGE_ID,
      }),
      aiGeneratedSummary: "AI-generated summary placeholder for the formatted blocks post.",
      aiGeneratedTitle: "AI-generated title placeholder for the formatted blocks post",
      teamId: ALL_HANDS_TEAM_ID,
      authorId: austinMember.id,
      createdAt: new Date("2026-01-15T09:00:00.000Z"),
    },
  });

  await db.teamMessageBoardPost.createMany({
    data: [
      {
        id: ALL_HANDS_LAUNCH_RETRO_POST_ID,
        title: textDocument(["Launch retro: what we should keep for the next release"]),
        content: textDocument([
          "Yesterday's launch was our smoothest so far, especially the staged rollout and the shared incident channel.",
          "The main thing I would change is freezing customer-facing copy a day earlier. We were still reconciling screenshots while the release candidate was already in QA. What else should become part of the default launch checklist?",
        ]),
        aiGeneratedSummary:
          "A retrospective on the staged launch, with a proposal to freeze customer-facing copy earlier.",
        aiGeneratedTitle: "Launch retro: what we should keep for the next release",
        teamId: ALL_HANDS_TEAM_ID,
        authorId: fabiaMember.id,
        createdAt: new Date("2026-06-18T16:20:00.000Z"),
      },
      {
        id: DECISION_DEMO_POST_ID,
        title: textDocument(["Patterns from the first ten onboarding calls"]),
        content: textDocument([
          "A repeated theme: teams understand circles quickly, but they hesitate when deciding whether a discussion belongs in a post or a direct message.",
          "I think the product can teach this through the empty states instead of adding more documentation. I included the exact phrases customers used so we can preserve their language in the next copy pass.",
        ]),
        aiGeneratedSummary:
          "Customer research notes about circles, posts, direct messages, and opportunities to improve empty-state guidance.",
        aiGeneratedTitle: "Patterns from the first ten onboarding calls",
        teamId: ALL_HANDS_TEAM_ID,
        authorId: brunoMember.id,
        createdAt: new Date("2026-06-20T11:40:00.000Z"),
      },
      {
        id: "mentions-all-hands-summer-planning",
        title: textDocument(["Summer planning: sequencing search, mentions, and notifications"]),
        content: textDocument([
          "The three projects reinforce each other, but shipping them simultaneously would make it hard to separate adoption signals.",
          "My suggestion is search quality first, mentions second, then notification controls once we can observe how often people reference older conversations. Push back if there is a dependency I have missed.",
        ]),
        aiGeneratedSummary:
          "A proposed delivery sequence for search quality, mentions, and notification controls.",
        aiGeneratedTitle: "Summer planning: search, mentions, and notifications",
        teamId: ALL_HANDS_TEAM_ID,
        authorId: austinMember.id,
        createdAt: new Date("2026-06-23T09:15:00.000Z"),
      },
      {
        id: FABIA_ONLY_MENTION_VISUAL_POST_ID,
        title: textDocument(["Private launch brief for the next customer cohort"]),
        content: textDocument([
          "This private fixture exists so mention cards can be checked from an account without access to the referenced post.",
        ]),
        aiGeneratedSummary:
          "A private launch brief used to verify inaccessible post mention visuals.",
        aiGeneratedTitle: "Private launch brief for the next customer cohort",
        teamId: FABIA_TEAM_ID,
        authorId: fabiaMember.id,
        createdAt: new Date("2026-06-17T14:00:00.000Z"),
      },
      {
        id: "mentions-austin-only-search-ranking",
        title: textDocument(["Search ranking notes after testing real conversation titles"]),
        content: textDocument([
          "Exact title matches feel right, but short queries still overvalue old posts with repeated keywords in long comment threads.",
          "Next experiment: increase the weight of contiguous title matches, then add a modest recency boost rather than a hard time decay. I want to compare this against at least twenty natural queries before changing production settings.",
        ]),
        aiGeneratedSummary:
          "Private engineering notes on title weighting, comment keyword noise, and a possible recency boost.",
        aiGeneratedTitle: "Search ranking notes from real conversation titles",
        teamId: AUSTIN_TEAM_ID,
        authorId: austinMember.id,
        createdAt: new Date("2026-06-19T18:05:00.000Z"),
      },
      {
        id: "mentions-austin-only-editor-edge-cases",
        title: textDocument(["Editor edge cases to reproduce before the next TipTap upgrade"]),
        content: textDocument([
          "Keep a small fixture for copying atomic inline nodes between two editors, another for pasting into an empty list item, and one for collaboration updates arriving while a suggestion menu is open.",
          "The inline-node case is the most important because a block wrapper can look correct in static rendering while changing selection behavior in edit mode.",
        ]),
        aiGeneratedSummary:
          "A private checklist of editor regressions covering inline nodes, paste behavior, lists, and collaboration updates.",
        aiGeneratedTitle: "Editor edge cases before the next TipTap upgrade",
        teamId: AUSTIN_TEAM_ID,
        authorId: austinMember.id,
        createdAt: new Date("2026-06-21T20:30:00.000Z"),
      },
      {
        id: "mentions-austin-only-meili-checklist",
        title: textDocument(["Meilisearch reindex checklist for local seed changes"]),
        content: textDocument([
          "After resetting the database, verify that the posts index includes the new IDs, titles, plain-text content, author fields, and circle metadata.",
          "Also test with Austin and Bruno separately. Austin should find the private-circle fixtures; Bruno should only see shared-circle results even when he searches for an exact private title.",
        ]),
        aiGeneratedSummary:
          "A private verification checklist for seeded post indexing and tenant-token access filtering.",
        aiGeneratedTitle: "Meilisearch reindex checklist for local seed changes",
        teamId: AUSTIN_TEAM_ID,
        authorId: austinMember.id,
        createdAt: new Date("2026-06-24T14:10:00.000Z"),
      },
    ],
  });

  await db.teamMessageBoardPostCounts.createMany({
    data: [
      { id: ALL_HANDS_LAUNCH_RETRO_POST_ID, commentCount: 1 },
      { id: DECISION_DEMO_POST_ID, commentCount: 3 },
    ],
  });

  await db.teamMessageBoardPostComment.create({
    data: {
      id: ALL_HANDS_MENTION_VISUAL_COMMENT_ID,
      postId: ALL_HANDS_LAUNCH_RETRO_POST_ID,
      teamId: ALL_HANDS_TEAM_ID,
      authorId: fabiaMember.id,
      content: {
        type: "doc",
        content: [
          {
            type: "paragraph",
            content: [
              { type: "text", text: "Mention visual reference: " },
              {
                type: "mention",
                attrs: {
                  id: FABIA_TEAM_ID,
                  text: "Fabia Only",
                  itemType: "circle",
                  emoji: "👩‍💻",
                },
              },
              { type: "text", text: " and " },
              {
                type: "mention",
                attrs: {
                  id: FABIA_ONLY_MENTION_VISUAL_POST_ID,
                  text: "Private launch brief for the next customer cohort",
                  itemType: "post",
                  emoji: "👩‍💻",
                  contextLabel: "Fabia Only",
                },
              },
              { type: "text", text: " should both render as unavailable to Austin." },
            ],
          },
        ],
      },
      createdAt: new Date("2026-06-25T15:00:00.000Z"),
      updatedAt: new Date("2026-06-25T15:00:00.000Z"),
    },
  });

  await db.teamMessageBoardPostComment.createMany({
    data: [
      {
        id: DECISION_DEMO_LET_IT_RIDE_REPLY_ID,
        postId: DECISION_DEMO_POST_ID,
        teamId: ALL_HANDS_TEAM_ID,
        authorId: austinMember.id,
        content: textDocument([
          "I think the most important thing given how short we are on man-hours is that we just let it ride and ignore this. I think it'll sort itself out.",
        ]),
        createdAt: new Date("2026-06-20T12:05:00.000Z"),
      },
      {
        id: DECISION_DEMO_PUSHBACK_REPLY_ID,
        postId: DECISION_DEMO_POST_ID,
        teamId: ALL_HANDS_TEAM_ID,
        authorId: brunoMember.id,
        repliesToId: DECISION_DEMO_LET_IT_RIDE_REPLY_ID,
        content: textDocument([
          "Are you sure? Knowing if something is important enough to be a full post for everything rather then a small ask dm is a core behavioral change compared to how they use slack.",
        ]),
        createdAt: new Date("2026-06-20T12:20:00.000Z"),
      },
      {
        id: DECISION_DEMO_ACTIVATION_REPLY_ID,
        postId: DECISION_DEMO_POST_ID,
        teamId: ALL_HANDS_TEAM_ID,
        authorId: austinMember.id,
        repliesToId: DECISION_DEMO_LET_IT_RIDE_REPLY_ID,
        content: textDocument([
          "Our activation metric for new teams is their usage after 4 days. The initial worry might be an issue for them but it should resolve itself with time, and just adding more documentation and things to read could make it even worse for them on day 1.",
        ]),
        createdAt: new Date("2026-06-20T12:35:00.000Z"),
      },
    ],
  });

  await seedConversationFixtures({
    db,
    teamId: ALL_HANDS_TEAM_ID,
    austin: austinMember.id,
    bruno: brunoMember.id,
    fabia: fabiaMember.id,
    launchRetroPostId: ALL_HANDS_LAUNCH_RETRO_POST_ID,
    summerPlanningPostId: "mentions-all-hands-summer-planning",
  });

  await db.teamMessageBoardPost.create({
    data: {
      id: AUSTIN_TYPOGRAPHY_POST_ID,
      title: longFormTypographyTitle,
      content: longFormTypographyContent,
      aiGeneratedSummary: "AI-generated summary placeholder for the typography post.",
      aiGeneratedTitle: "AI-generated title placeholder for the typography post",
      teamId: ALL_HANDS_TEAM_ID,
      authorId: austinMember.id,
      createdAt: new Date("2026-01-15T09:05:00.000Z"),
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
      ...teamCreatedWithHead(new Date()),
      bookmarks: {
        createMany: {
          data: [
            {
              kind: "link",
              name: "Launch checklist",
              href: "https://www.notion.so",
              emoji: "🚀",
              position: "a0",
              addedByMemberId: BRUNO_MEMBER_ID,
            },
            {
              kind: "link",
              name: "Investor updates",
              href: "https://docs.google.com",
              position: "a1",
              addedByMemberId: BRUNO_MEMBER_ID,
            },
            {
              id: FRENS_BOOKMARK_FOLDER_ID,
              kind: "folder",
              name: "Reading",
              emoji: "📚",
              position: "a2",
              addedByMemberId: BRUNO_MEMBER_ID,
            },
            {
              kind: "link",
              parentId: FRENS_BOOKMARK_FOLDER_ID,
              name: "Paul Graham essays",
              href: "https://paulgraham.com/articles.html",
              position: "a0",
              addedByMemberId: BRUNO_MEMBER_ID,
            },
            {
              kind: "link",
              parentId: FRENS_BOOKMARK_FOLDER_ID,
              name: "Stratechery",
              href: "https://stratechery.com",
              position: "a1",
              addedByMemberId: BRUNO_MEMBER_ID,
            },
          ],
        },
      },
      teamMembers: {
        createMany: {
          data: [
            {
              ...defaultTeamMemberNotificationPreferences,
              memberId: brunoMember.id,
              role: "owner",
            },
            {
              ...defaultTeamMemberNotificationPreferences,
              memberId: austinMember.id,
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
      aiGeneratedSummary: `AI-generated summary placeholder for test post ${number + 1}.`,
      aiGeneratedTitle: `AI-generated title placeholder for test post ${number + 1}`,
      teamId: FRENS_TEAM_ID,
      authorId: brunoMember.id,
      createdAt: new Date(Date.now() + number * 1000),
    })),
  });

  // Create a post in the shared All Hands team with 200 comments
  const baseTime = new Date("2026-01-15T10:00:00.000Z");

  await db.teamMessageBoardPost.create({
    data: {
      id: ALL_HANDS_DISCUSSION_POST_ID,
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
      aiGeneratedSummary: "AI-generated summary placeholder for the discussion thread.",
      aiGeneratedTitle: "AI-generated title placeholder for the discussion thread",
      teamId: ALL_HANDS_TEAM_ID,
      authorId: brunoMember.id,
      createdAt: baseTime,
      counts: { create: { commentCount: 200 } },
    },
  });

  // Simple seeded PRNG for deterministic but visually random distribution
  const seededRandom = (seed: number) => {
    const x = Math.sin(seed * 9999) * 10_000;
    return x - Math.floor(x);
  };

  const authors = [brunoMember.id, fabiaMember.id, austinMember.id];
  const commentIds: string[] = [];
  const topLevelCommentIds: string[] = [];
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
      const replyIndex = Math.floor(replyRandom ** 2 * topLevelCommentIds.length);
      repliesToId = topLevelCommentIds[Math.min(replyIndex, topLevelCommentIds.length - 1)];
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
      postId: ALL_HANDS_DISCUSSION_POST_ID,
      teamId: ALL_HANDS_TEAM_ID,
      authorId: authors[authorIndex],
      createdAt: commentTime,
      updatedAt: commentTime,
      repliesToId,
    });

    commentIds.push(commentId);
    if (repliesToId === null) {
      topLevelCommentIds.push(commentId);
    }
  }

  await db.teamMessageBoardPostComment.createMany({ data: commentData });

  // Add random reactions to comments (at least 300, skipping duplicates)
  const teamMemberIds = [
    ALL_HANDS_OWNER_TEAM_MEMBER_ID,
    ALL_HANDS_MEMBER_TEAM_MEMBER_ID,
    ALL_HANDS_ADMIN_TEAM_MEMBER_ID,
  ];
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
      postId: ALL_HANDS_DISCUSSION_POST_ID,
      emoji,
    });
  }

  await db.teamMessageBoardPostReaction.createMany({ data: postReactionData });

  // Create ~1000 DMs between Bruno (brunost.john@icloud.com) and Austin
  const dmBaseTime = new Date("2025-10-01T09:00:00.000Z");
  let dmCumulativeTime = 0;

  const dmData: (Prisma.MemberChatMessageCreateManyInput & { createdAt: Date })[] = [];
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
  }

  await db.memberChatMessage.createMany({ data: dmData });

  await db.memberChatConversation.createMany({
    data: [
      { fromMemberId: BRUNO_MEMBER_ID, toMemberId: AUSTIN_MEMBER_ID, unreadCount: 4 },
      { fromMemberId: AUSTIN_MEMBER_ID, toMemberId: BRUNO_MEMBER_ID, unreadCount: 7 },
    ].map(({ fromMemberId, toMemberId, unreadCount }) => {
      const incoming = dmData.filter(
        (message) => message.fromMemberId === fromMemberId && message.toMemberId === toMemberId,
      );
      const lastReadMessage = incoming.at(-unreadCount - 1);

      return {
        fromMemberId,
        toMemberId,
        lastReadMessageId: lastReadMessage?.id ?? null,
        unreadCount: incoming.filter(
          (message) => !lastReadMessage || message.createdAt > lastReadMessage.createdAt,
        ).length,
      };
    }),
  });

  // Create ~1000 notifications spread across 30 days for Bruno and Austin
  const notifBaseTime = new Date("2025-11-01T08:00:00.000Z");
  const NOTIF_SPAN_DAYS = 30;

  const notifCircles = [
    { id: FRENS_TEAM_ID, name: "Frens", slug: "frens", emoji: "👩‍💻" },
    {
      id: ALL_HANDS_TEAM_ID,
      name: "All Hands",
      slug: "all-hands",
      emoji: "👩‍💻",
    },
  ];

  const notifPostIds = [
    ALL_HANDS_DISCUSSION_POST_ID,
    ...Array.from({ length: 9 }, (_, k) => testPostId(k)),
  ];

  const notifActors = [
    { firstName: "Fabia", lastName: "Becaus", memberId: FABIA_MEMBER_ID },
    { firstName: "Bruno", lastName: "St John", memberId: BRUNO_MEMBER_ID },
    { firstName: "Austin", lastName: "Powers", memberId: AUSTIN_MEMBER_ID },
  ];

  const notifTypes = ["new-circle-post", "new-post-activity", "added-to-circle"];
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
      case "new-post-activity":
        subject = `${actor.firstName} replied to "Post ${i % 10}".`;
        body = `${actor.firstName}: Notification ${i} reply content.`;
        tags = ["circles", "posts"];
        deleteKeys = [`team::${circle.id}`, `post::${postId}`];
        readKeys = [`post::${postId}`];
        data = {
          circleId: circle.id,
          workflow: "new-post-activity",
          workflowVariant: "single",
          tags,
          postId,
          replyAuthors: [
            {
              firstName: actor.firstName,
              lastName: actor.lastName,
              id: actor.memberId,
            },
          ],
        };
        redirectUrl = `/circles/${circle.slug}/conversation/${postId}`;
        break;
      case "added-to-circle":
        subject = `${actor.firstName} added you to ${circle.emoji}${circle.name}.`;
        body = `You've been added to the circle ${circle.name}.`;
        tags = ["circles"];
        deleteKeys = [`team::${circle.id}`];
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
      default:
        throw new Error(`Unknown notification type: ${notifType}`);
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

  const chungusTopLevelReplies = commentData.filter(({ repliesToId }) => !repliesToId);
  const chungusReplyById = new Map(commentData.map((comment) => [comment.id, comment]));
  const chungusDirectSubReplies = commentData.filter(({ repliesToId }) => {
    if (!repliesToId) return false;
    return !chungusReplyById.get(repliesToId)?.repliesToId;
  });
  const earlyChungusReply = requiredSeedValue(chungusTopLevelReplies[2], "early Chungus reply");
  const middleChungusReply = requiredSeedValue(
    chungusTopLevelReplies[Math.floor(chungusTopLevelReplies.length / 2)],
    "middle Chungus reply",
  );
  const lateChungusReply = requiredSeedValue(chungusTopLevelReplies.at(-2), "late Chungus reply");
  const deepChungusSubReply = requiredSeedValue(
    chungusDirectSubReplies[Math.floor(chungusDirectSubReplies.length * 0.75)],
    "deep Chungus subreply",
  );
  const lastChungusSubReply = requiredSeedValue(
    chungusDirectSubReplies.at(-1),
    "last Chungus subreply",
  );
  const permalinkNotificationTime = Date.now();
  const permalinkNotificationTargets = [
    {
      body: "A reply in the launch retrospective outside the Chungus thread.",
      commentId: ALL_HANDS_MENTION_VISUAL_COMMENT_ID,
      postId: ALL_HANDS_LAUNCH_RETRO_POST_ID,
      subject: "Fabia mentioned you in the launch retrospective.",
    },
    {
      body: "An early parent reply in the Chungus discussion.",
      commentId: earlyChungusReply.id,
      postId: ALL_HANDS_DISCUSSION_POST_ID,
      subject: "Fabia replied near the start of Chungus Discussion Thread.",
    },
    {
      body: "A parent reply around the middle of the Chungus discussion.",
      commentId: middleChungusReply.id,
      postId: ALL_HANDS_DISCUSSION_POST_ID,
      subject: "Fabia replied midway through Chungus Discussion Thread.",
    },
    {
      body: "A parent reply near the end of the Chungus discussion.",
      commentId: lateChungusReply.id,
      postId: ALL_HANDS_DISCUSSION_POST_ID,
      subject: "Fabia replied deep in Chungus Discussion Thread.",
    },
    {
      body: "A nested reply deep in the Chungus discussion.",
      commentId: deepChungusSubReply.id,
      parentCommentId: requiredSeedValue(
        deepChungusSubReply.repliesToId,
        "deep Chungus subreply parent",
      ),
      postId: ALL_HANDS_DISCUSSION_POST_ID,
      subject: "Fabia replied to a comment deep in Chungus Discussion Thread.",
    },
    {
      body: "The last directly nested reply in the Chungus discussion.",
      commentId: lastChungusSubReply.id,
      parentCommentId: requiredSeedValue(
        lastChungusSubReply.repliesToId,
        "last Chungus subreply parent",
      ),
      postId: ALL_HANDS_DISCUSSION_POST_ID,
      subject: "Fabia replied near the bottom of Chungus Discussion Thread.",
    },
  ];

  notificationData.push(
    ...permalinkNotificationTargets.map(
      ({ body, commentId, parentCommentId, postId, subject }, index) => {
        const createdAt = new Date(permalinkNotificationTime - index * 60_000);
        const hash = parentCommentId
          ? `#reply-${parentCommentId}-subreply-${commentId}`
          : `#reply-${commentId}`;
        const notificationType = "new-post-activity";

        return {
          id: createId(),
          memberId: AUSTIN_MEMBER_ID,
          subject,
          body,
          isRead: false,
          readAt: null,
          tags: ["circles", "posts"],
          deleteKeys: [
            `team::${ALL_HANDS_TEAM_ID}`,
            `post::${postId}`,
            ...(parentCommentId ? [`reply::${parentCommentId}`] : []),
            `reply::${commentId}`,
          ],
          readKeys: [`post::${postId}`],
          data: {
            circleId: ALL_HANDS_TEAM_ID,
            workflow: notificationType,
            workflowVariant: "single",
            tags: ["circles", "posts"],
            postId,
          },
          redirectUrl: `/circles/all-hands/conversation/${postId}${hash}`,
          notificationType,
          createdAt,
          updatedAt: createdAt,
        };
      },
    ),
  );

  await db.notification.createMany({ data: notificationData });

  const eventPosts = await db.teamMessageBoardPost.findMany({ select: { id: true } });
  for (const { id } of eventPosts) {
    await materializePostEvents(db, id);
  }

  const eventTeams = await db.team.findMany({ select: { id: true } });
  for (const { id } of eventTeams) {
    await materializeTeamFeedEvents(db, id);
  }

  const countedConversations = await db.memberChatConversation.findMany({ select: { id: true } });
  for (const { id } of countedConversations) {
    await materializeConversationCounts(db, id);
  }

  await seedAgentConversations({ db, memberId: BRUNO_MEMBER_ID });

  await seedAgentMemories(db, reintersect.id);
};
