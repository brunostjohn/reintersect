import type { Member, TeamVisibility, WorkspaceIntegration } from "@reintersect/database";
import type { ExternalReferenceDetails } from "@reintersect/effect/schema";
import type { JSONContent } from "@tiptap/core";
import { createId } from "@paralleldrive/cuid2";
import { type APIRequestContext, type Browser, expect, type Page } from "@playwright/test";
import { PrismaPg } from "@prisma/adapter-pg";
import {
  BRUNO_USER_ID,
  PrismaClient,
  PrismaClientService,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { isChatCapableCircle } from "@reintersect/database/circleChat";
import {
  CHAT_CAPABLE_PEER_SELECT,
  writeConversationSurface,
} from "@reintersect/database/circleChat/prisma";
import { Prisma, type TeamKind } from "@reintersect/database/generatedClient";
import {
  adjustPostCounts,
  adjustTeamHeadCounters,
  advanceTeamHead,
  postCounts,
  postCountsSelect,
  teamHead,
  teamHeadSelect,
  teamMemberReadState,
  teamMemberReadStateSelect,
  updateConversationState,
} from "@reintersect/database/turnState";
import {
  buildSortPath,
  clampSortPath,
  createUlid,
  decodeUlidTime,
  deterministicUlid,
} from "@reintersect/database/ulid";
import {
  agentConversationTypingRedisKey,
  agentConversationViewingRedisKey,
  circleChatViewingRedisKey,
  connectorLinkOfTarget,
  E2E_SWITCHABLE_FLAGS,
  type E2eFlagSwitch,
  E2eFlagSwitchSchema,
  messageViewingRedisKey,
  parseConnectorResourceUrl,
  parseReintersectReferenceLocation,
  REALTIME_ACTIVITY_VIEWING_TTL,
  snapshotOfReferenceDetails,
} from "@reintersect/effect/schema";
import { RedisClientService } from "@reintersect/effect/services";
import { generateInviteCode } from "@reintersect/effect/workspaceAccess";
import { textDocument } from "@reintersect/tiptap/isomorphic";
import {
  Cause,
  Clock,
  Duration,
  Effect,
  Layer,
  ManagedRuntime,
  Match,
  Option,
  Schedule,
  Schema,
} from "effect";
import {
  expectCircleOpen,
  expectConversationOpen,
  waitForAppStartup,
} from "$e2e/fixtures/circleSurface";
import { shortId } from "$e2e/fixtures/shortId";
import { loginAs } from "$e2e/fixtures/users";

if (!process.env.DATABASE_URL) {
  throw new Error("DATABASE_URL is not set — is playwright.config.ts loaded?");
}

const adapter = new PrismaPg({ connectionString: process.env.DATABASE_URL, max: 1 });

const TestPrismaLayer = PrismaService.Default.pipe(
  Layer.provide(Layer.succeed(PrismaClientService, new PrismaClient({ adapter }))),
);
const TestLayer = Layer.mergeAll(TestPrismaLayer, RedisClientService.Default).pipe(
  Layer.provide(Layer.scope),
);
const DEFAULT_INVITE_EXPIRY_DAYS = 7;
const DEFAULT_TRIAL_DAYS = 30;

export const TestRuntime = ManagedRuntime.make(TestLayer);

const isDeadlock = (error: unknown) =>
  error instanceof Error && /deadlock detected/i.test(error.message);

const CONTENDED_DELETE_RETRY = Schedule.jittered(
  Schedule.compose(Schedule.exponential(Duration.millis(50)), Schedule.recurs(5)),
);

const retryOnDeadlock = <A, E, R>(effect: Effect.Effect<A, E, R>) =>
  effect.pipe(
    Effect.sandbox,
    Effect.retry({
      while: (cause: Cause.Cause<E>) => isDeadlock(Cause.squash(cause)),
      schedule: CONTENDED_DELETE_RETRY,
    }),
    Effect.unsandbox,
  );

const deleteTestUser = Effect.fn("deleteTestUser")(function* (userId: string) {
  const db = yield* PrismaService;

  yield* db
    .$transaction(
      Effect.gen(function* () {
        yield* db.notification.deleteMany({ where: { member: { userId } } });
        yield* db.memberFavourite.deleteMany({ where: { owner: { userId } } });
        yield* db.memberChatMessageReaction.deleteMany({ where: { member: { userId } } });
        yield* db.memberChatMessage.deleteMany({
          where: { OR: [{ fromMember: { userId } }, { toMember: { userId } }] },
        });
        yield* db.memberChatConversation.deleteMany({
          where: { OR: [{ fromMember: { userId } }, { toMember: { userId } }] },
        });
        yield* db.user.deleteMany({ where: { id: userId } });
      }),
    )
    .pipe(
      retryOnDeadlock,
      Effect.retry({
        while: (error) => error._tag === "PrismaForeignKeyConstraintError",
        schedule: CONTENDED_DELETE_RETRY,
      }),
    );
});

const deleteTestWorkspace = Effect.fn("deleteTestWorkspace")(function* (organizationId: string) {
  const db = yield* PrismaService;

  yield* db.organization.deleteMany({ where: { id: organizationId } }).pipe(retryOnDeadlock);
});

const deleteTestWorkspaceById = async (organizationId: string) =>
  deleteTestWorkspace(organizationId).pipe(TestRuntime.runPromise);

const deleteTestCircle = Effect.fn("deleteTestCircle")(function* (id: string) {
  const db = yield* PrismaService;

  yield* db.team.deleteMany({ where: { id } }).pipe(retryOnDeadlock);
});

const deleteTestPost = Effect.fn("deleteTestPost")(function* (id: string) {
  const db = yield* PrismaService;

  yield* db
    .$transaction(
      Effect.gen(function* () {
        const post = yield* db.teamMessageBoardPost.findUnique({
          where: { id },
          select: { feedEvent: { select: { id: true } }, teamId: true },
        });

        if (post === null) return;

        yield* adjustTeamHeadCounters({
          teamId: post.teamId,
          postDelta: -1,
          eventDelta: post.feedEvent === null ? 0 : -1,
        });
        yield* db.teamMessageBoardPost.delete({ where: { id } });
      }),
    )
    .pipe(retryOnDeadlock);
});

const deleteTestCircleMembership = Effect.fn("deleteTestCircleMembership")(function* (id: string) {
  const db = yield* PrismaService;

  yield* db.teamMember.deleteMany({ where: { id } }).pipe(retryOnDeadlock);
});

const deleteTestWorkspaceIntegration = Effect.fn("deleteTestWorkspaceIntegration")(function* (
  id: string,
) {
  const db = yield* PrismaService;

  yield* db.workspaceIntegration.deleteMany({ where: { id } }).pipe(retryOnDeadlock);
});

interface CreateTestUserOptions {
  email: string;
  firstName: string;
  lastName: string;
}

const createTestUserDirect = Effect.fn("createTestUser")(function* ({
  email,
  firstName,
  lastName,
}: CreateTestUserOptions) {
  const db = yield* PrismaService;
  return yield* db.$transaction(
    Effect.gen(function* () {
      const user = yield* db.user.create({
        data: {
          id: createId(),
          email,
          firstName,
          lastName,
          normalizedEmail: email.toLowerCase(),
          emailVerified: true,
          name: `${firstName} ${lastName}`,
        },
      });

      return {
        user,
        deleteUser: () => deleteTestUser(user.id).pipe(TestRuntime.runPromise),
      };
    }),
  );
});

interface AddMemberToOrganizationOptions {
  userId: string;
  organizationId: string;
  role?: Member["role"];
  subtitle?: string;
}

const addMemberToOrganizationEffect = Effect.fn("AddMemberToOrganization")(function* ({
  userId,
  organizationId,
  role = "member",
  subtitle,
}: AddMemberToOrganizationOptions) {
  const db = yield* PrismaService;

  const member = yield* db.member.create({ data: { userId, organizationId, role, subtitle } });
  yield* db.actor.create({
    data: { id: member.id, kind: "member", memberId: member.id, createdAt: member.createdAt },
  });
  return member;
});

export const addMemberToOrganization = async (info: AddMemberToOrganizationOptions) =>
  addMemberToOrganizationEffect(info).pipe(Effect.provide(TestPrismaLayer), Effect.runPromise);

const approveTestEmailEffect = Effect.fn("approveTestEmail")(function* (email: string) {
  const db = yield* PrismaService;
  const normalizedEmail = email.toLowerCase();
  const approval = { accepted: true, acceptedAt: new Date(), approvedVia: "retool" as const };

  yield* db.waitlist
    .upsert({
      where: { email: normalizedEmail },
      create: { ...approval, email: normalizedEmail },
      update: approval,
    })
    .pipe(retryOnDeadlock);

  return { email: normalizedEmail };
});

const BetterAuthSessionUser = Schema.Struct({ user: Schema.Struct({ email: Schema.String }) });

const approveSessionUser = async (requestContext: APIRequestContext) => {
  const response = await requestContext.get("/auth/get-session");
  await expect(response).toBeOK();
  const { user } = Schema.decodeUnknownSync(BetterAuthSessionUser)(await response.json());

  await approveTestEmailEffect(user.email).pipe(TestRuntime.runPromise);
};

const CreatedWorkspace = Schema.Struct({ id: Schema.String, name: Schema.String });

const workspaceSlug = async (organizationId: string) =>
  Effect.gen(function* () {
    const db = yield* PrismaService;
    const organization = yield* db.organization.findUniqueOrThrow({
      where: { id: organizationId },
      select: { slug: true },
    });

    return organization.slug;
  }).pipe(TestRuntime.runPromise);

export type WorkspaceCircleChat = "off" | "workerOn";

const CIRCLE_CHAT_SWITCHES = {
  off: { e2eFlagsOff: E2E_SWITCHABLE_FLAGS, e2eWorkerFlagsOn: [] },
  workerOn: { e2eFlagsOff: [], e2eWorkerFlagsOn: E2E_SWITCHABLE_FLAGS },
} as const satisfies Record<WorkspaceCircleChat, E2eFlagSwitch>;

const circleChatSwitchMetadata = (circleChat: WorkspaceCircleChat) =>
  Schema.encodeSync(E2eFlagSwitchSchema)(CIRCLE_CHAT_SWITCHES[circleChat]);

interface SetWorkspaceCircleChatOptions {
  circleChat: WorkspaceCircleChat;
  organizationId: string;
}

export const setWorkspaceCircleChat = async ({
  circleChat,
  organizationId,
}: SetWorkspaceCircleChatOptions) =>
  Effect.gen(function* () {
    const db = yield* PrismaService;

    yield* db.organization.update({
      where: { id: organizationId },
      data: { metadata: circleChatSwitchMetadata(circleChat) },
    });

    return { circleChat, organizationId };
  }).pipe(TestRuntime.runPromise);

interface TestWorkspaceInfo {
  circleChat?: WorkspaceCircleChat;
  name?: string;
  provisioning?: BetterAuthWorkspaceProvisioning;
  slug?: string;
  trialDays?: number;
}

interface BetterAuthWorkspaceProvisioning {
  session: {
    requestContext: APIRequestContext;
    setActiveOrganization: (organizationId: string) => Promise<void>;
  };
  type: "better-auth";
}

export const createTestWorkspace = async ({
  circleChat,
  name = `E2E Workspace ${shortId()}`,
  provisioning,
  slug = `e2e-ws-${shortId()}`.toLowerCase(),
  trialDays = DEFAULT_TRIAL_DAYS,
}: TestWorkspaceInfo = {}) => {
  if (provisioning?.type === "better-auth") {
    await approveSessionUser(provisioning.session.requestContext);

    const response = await provisioning.session.requestContext.post("/workspace", {
      multipart: { name },
    });
    await expect(response).toBeOK();
    const workspace = Schema.decodeUnknownSync(CreatedWorkspace)(await response.json());

    try {
      if (circleChat !== undefined) {
        await setWorkspaceCircleChat({ circleChat, organizationId: workspace.id });
      }

      await provisioning.session.setActiveOrganization(workspace.id);
      await setWorkspaceTrialDaysRemaining(workspace.id, trialDays);
      return {
        id: workspace.id,
        name: workspace.name,
        slug: await workspaceSlug(workspace.id),
        deleteWorkspace: () => deleteTestWorkspaceById(workspace.id),
      };
    } catch (error: unknown) {
      await deleteTestWorkspaceById(workspace.id);
      throw error;
    }
  }

  return Effect.gen(function* () {
    const db = yield* PrismaService;
    const org = yield* db.organization.create({
      data: {
        id: createId(),
        name,
        slug,
        metadata: circleChat === undefined ? undefined : circleChatSwitchMetadata(circleChat),
      },
    });
    const trialStart = new Date();
    const trialEnd = new Date(trialStart.getTime() + Duration.toMillis(Duration.days(trialDays)));
    yield* db.subscription.create({
      data: {
        plan: "cartographer",
        referenceId: org.id,
        status: "trialing",
        periodStart: trialStart,
        periodEnd: trialEnd,
        cancelAtPeriodEnd: false,
        seats: 1,
        trialStart,
        trialEnd,
        billingInterval: "month",
      },
    });
    return {
      id: org.id,
      name: org.name,
      slug: org.slug,
      deleteWorkspace: () => deleteTestWorkspaceById(org.id),
    };
  }).pipe(TestRuntime.runPromise);
};

const isChatCircle = async (teamId: string) =>
  Effect.gen(function* () {
    const db = yield* PrismaService;

    const team = yield* db.team.findUniqueOrThrow({
      where: { id: teamId },
      select: { kind: true, connectPeer: { select: CHAT_CAPABLE_PEER_SELECT } },
    });

    return team.kind === "chat" && isChatCapableCircle(team);
  }).pipe(TestRuntime.runPromise);

export interface TestCircle {
  deleteCircle: () => Promise<void>;
  emoji: string;
  id: string;
  kind: TeamKind;
  name: string;
  navigateTo: (options: NavigateToCircleOptions) => Promise<void>;
  navigateToSettings: (options: NavigateToCircleSettingsOptions) => Promise<void>;
  slug: string;
  url: string;
  visibility: TeamVisibility;
}

interface NavigateToCircleSettingsOptions {
  page: Page;
  section?: CircleSettingsSection;
}

interface NavigateToCircleOptions {
  page: Page;
}

type CircleSettingsSection = "access" | "general" | "members";

const CIRCLE_SETTINGS_SECTION_NAMES = {
  access: "Access",
  general: "General",
  members: "Members",
} as const satisfies Record<CircleSettingsSection, string>;

interface CreateCircleOptions {
  emoji?: string;
  external?: boolean;
  kind?: TeamKind;
  members?: readonly CreateCircleMemberOptions[];
  name?: string;
  organizationId: string;
  ownerMemberId: string;
  slug?: string;
  visibility?: TeamVisibility;
}

interface CreateCircleMemberOptions {
  memberId: string;
  role?: "admin" | "member";
}

export const createCircle = async ({
  emoji = "🧪",
  external = false,
  kind = "chat",
  members = [],
  name = `E2E Circle ${shortId()}`,
  organizationId,
  ownerMemberId,
  slug = `e2e-circle-${shortId()}`,
  visibility = "private",
}: CreateCircleOptions): Promise<TestCircle> =>
  Effect.gen(function* () {
    const db = yield* PrismaService;
    const createdAt = new Date();
    const circle = yield* db.team.create({
      data: {
        createdAt,
        emoji,
        external,
        head: { create: { createdAt } },
        id: createId(),
        kind,
        name,
        orgId: organizationId,
        slug,
        teamMembers: {
          create: [
            {
              memberId: ownerMemberId,
              notificationMode: "relevant",
              role: "owner",
            },
            ...members.map(({ memberId, role = "member" }) => ({
              memberId,
              notificationMode: "relevant" as const,
              role,
            })),
          ],
        },
        visibility,
      },
    });

    return {
      deleteCircle: () => deleteTestCircle(circle.id).pipe(TestRuntime.runPromise),
      emoji: circle.emoji,
      id: circle.id,
      kind: circle.kind,
      name: circle.name,
      navigateTo: async ({ page }: NavigateToCircleOptions) => {
        await page.goto(`/circles/${circle.slug}`, { waitUntil: "load" });
        await expect(page).toHaveURL(`/circles/${circle.slug}`);
        await expectCircleOpen({
          page,
          name: circle.name,
          chatCircle: await isChatCircle(circle.id),
        });
        await waitForAppStartup(page);
      },
      navigateToSettings: async ({ page, section }: NavigateToCircleSettingsOptions) => {
        const url = `/settings/circle/${circle.slug}/${section ?? "general"}`;
        const heading = page.getByRole("heading", {
          name: CIRCLE_SETTINGS_SECTION_NAMES[section ?? "general"],
          exact: true,
        });

        await expect(async () => {
          await page.goto(url, { waitUntil: "load" });
          await expect(heading).toBeVisible({ timeout: 12_000 });
        }).toPass({ intervals: [500, 1000], timeout: 30_000 });

        await expect(page).toHaveURL(url);
      },
      slug: circle.slug,
      url: `/circles/${circle.slug}`,
      visibility: circle.visibility,
    };
  }).pipe(TestRuntime.runPromise);

interface CreateCircleMembershipOptions {
  circle: Pick<TestCircle, "id">;
  memberId: string;
  role?: "admin" | "member";
}

export const createCircleMembership = async ({
  circle,
  memberId,
  role = "member",
}: CreateCircleMembershipOptions) =>
  Effect.gen(function* () {
    const db = yield* PrismaService;
    const team = yield* db.team.findUniqueOrThrow({
      where: { id: circle.id },
      select: teamHeadSelect,
    });
    const membership = yield* db.teamMember.create({
      data: {
        id: createId(),
        memberId,
        notificationMode: "relevant",
        readState: { create: { lastSeenActivityId: teamHead(team).latestActivityId } },
        role,
        teamId: circle.id,
      },
    });

    return {
      deleteMembership: () =>
        deleteTestCircleMembership(membership.id).pipe(TestRuntime.runPromise),
      id: membership.id,
    };
  }).pipe(TestRuntime.runPromise);

interface GetCircleActivityWatermarkOptions {
  memberId: string;
  teamId: string;
}

export const getCircleActivityWatermark = async ({
  memberId,
  teamId,
}: GetCircleActivityWatermarkOptions) =>
  Effect.gen(function* () {
    const db = yield* PrismaService;

    const membership = yield* db.teamMember.findFirstOrThrow({
      where: { memberId, teamId },
      select: { ...teamMemberReadStateSelect, team: { select: teamHeadSelect } },
    });

    return {
      lastSeenActivityId: teamMemberReadState(membership).lastSeenActivityId,
      team: { latestActivityId: teamHead(membership.team).latestActivityId },
    };
  }).pipe(TestRuntime.runPromise);

export interface TestPost {
  deletePost: () => Promise<void>;
  id: string;
  navigateTo: (options: NavigateToPostOptions) => Promise<void>;
  title: string;
  url: string;
}

interface GetPostReadWatermarkOptions {
  memberId: string;
  postId: string;
}

export const getPostReadWatermark = async ({ memberId, postId }: GetPostReadWatermarkOptions) =>
  Effect.gen(function* () {
    const db = yield* PrismaService;
    return yield* db.teamMessageBoardPostSubscriber.findFirst({
      where: { postId, teamMember: { memberId } },
      select: { lastSeenReplyId: true, lastSeenActivityId: true, notificationPreference: true },
    });
  }).pipe(TestRuntime.runPromise);

export const getPostAmbientActivity = (postId: string) =>
  Effect.gen(function* () {
    const db = yield* PrismaService;

    const post = yield* db.teamMessageBoardPost.findUniqueOrThrow({
      where: { id: postId },
      select: {
        ...postCountsSelect,
        promotedByMemberId: true,
        feedEvent: { select: { activitySortPath: true } },
        activity: {
          orderBy: { id: "desc" },
          select: { id: true, actor: { select: { kind: true, displayName: true } } },
        },
      },
    });

    return {
      appEventCount: postCounts(post).appEventCount,
      promotedByMemberId: post.promotedByMemberId,
      feedEvent: post.feedEvent,
      activity: post.activity,
    };
  }).pipe(TestRuntime.runPromise);

interface SetPostNotificationPreferenceOptions {
  memberId: string;
  postId: string;
  notificationPreference: "default" | "following" | "muted";
}

export const setPostNotificationPreference = ({
  memberId,
  postId,
  notificationPreference,
}: SetPostNotificationPreferenceOptions) =>
  Effect.gen(function* () {
    const db = yield* PrismaService;

    const post = yield* db.teamMessageBoardPost.findUniqueOrThrow({ where: { id: postId } });
    const teamMember = yield* db.teamMember.findFirstOrThrow({
      where: { memberId, teamId: post.teamId },
    });

    yield* db.teamMessageBoardPostSubscriber.upsert({
      where: { postId_teamMemberId: { postId, teamMemberId: teamMember.id } },
      create: { id: createId(), postId, teamMemberId: teamMember.id, notificationPreference },
      update: { notificationPreference },
    });
  }).pipe(TestRuntime.runPromise);

interface CreatePostNotificationOptions {
  memberId: string;
  post: Pick<TestPost, "id" | "title" | "url">;
  circle: Pick<TestCircle, "id" | "name" | "emoji">;
}

export const createPostNotification = ({ memberId, post, circle }: CreatePostNotificationOptions) =>
  Effect.gen(function* () {
    const db = yield* PrismaService;

    const notification = yield* db.notification.create({
      data: {
        id: createId(),
        memberId,
        subject: post.title,
        body: `New conversation in ${circle.name}`,
        notificationType: "new-circle-post",
        redirectUrl: post.url,
        tags: ["circles", "posts"],
        deleteKeys: [`team::${circle.id}`, `post::${post.id}`],
        readKeys: [`post::${post.id}`],
        data: {
          workflow: "new-circle-post",
          circleId: circle.id,
          circleName: circle.name,
          circleEmoji: circle.emoji,
          postId: post.id,
          tags: ["circles", "posts"],
        },
      },
    });

    return {
      id: notification.id,
      deleteNotification: () =>
        db.notification.deleteMany({ where: { id: notification.id } }).pipe(TestRuntime.runPromise),
      getReadState: () =>
        db.notification
          .findUniqueOrThrow({ where: { id: notification.id }, select: { isRead: true } })
          .pipe(TestRuntime.runPromise),
    };
  }).pipe(TestRuntime.runPromise);

interface NavigateToPostOptions {
  page: Page;
}

interface CreatePostOptions {
  authorMemberId: string;
  circle: Pick<TestCircle, "id" | "slug">;
  content?: string;
  contentJson?: JSONContent;
  title?: string;
}

export const createPost = async ({
  authorMemberId,
  circle,
  content = `E2E post content ${shortId()}`,
  contentJson,
  title = `E2E Post ${shortId()}`,
}: CreatePostOptions): Promise<TestPost> =>
  Effect.gen(function* () {
    const db = yield* PrismaService;
    const id = createId();
    const { post, feedEventId } = yield* db.$transaction(
      Effect.gen(function* () {
        yield* db.$queryRaw(
          Prisma.sql`SELECT "id" FROM "Team" WHERE "id" = ${circle.id} FOR UPDATE`,
        );

        const team = yield* db.team.findUniqueOrThrow({
          where: { id: circle.id },
          select: teamHeadSelect,
        });
        const nowMs = Date.now();
        const eventId = clampSortPath({
          candidate: createUlid(nowMs),
          lastSortPath: teamHead(team).latestActivityId,
          nowMs,
        });
        const createdAt = new Date(decodeUlidTime(eventId));

        yield* adjustTeamHeadCounters({
          teamId: circle.id,
          postDelta: 1,
          eventDelta: 1,
          activityId: eventId,
        });

        const createdPost = yield* db.teamMessageBoardPost.create({
          data: {
            authorId: authorMemberId,
            content: contentJson ?? textDocument(content),
            counts: { create: { commentCount: 0, eventCount: 0, updatedAt: createdAt } },
            createdAt,
            feedEvent: {
              create: {
                activitySortPath: eventId,
                id: eventId,
                sortPath: eventId,
                teamId: circle.id,
              },
            },
            id,
            teamId: circle.id,
            title: textDocument(title),
            updatedAt: createdAt,
          },
        });

        yield* db.teamMessageBoardActivity.create({
          data: {
            actorId: authorMemberId,
            createdAt,
            id: eventId,
            postId: id,
            teamId: circle.id,
          },
        });

        return { post: createdPost, feedEventId: eventId };
      }),
    );

    yield* writeConversationSurface({
      postId: post.id,
      title: { titleText: title, titleSource: "person" },
      feedEventId: Option.some(feedEventId),
      engaged: true,
    });

    return {
      deletePost: () => deleteTestPost(post.id).pipe(TestRuntime.runPromise),
      id: post.id,
      navigateTo: async ({ page }: NavigateToPostOptions) => {
        const url = `/circles/${circle.slug}/conversation/${post.id}`;
        await page.goto(url, { waitUntil: "load" });
        await expect(page).toHaveURL(url);
        await expectConversationOpen({
          page,
          postId: post.id,
          title,
          chatCircle: await isChatCircle(circle.id),
        });
        await waitForAppStartup(page);
      },
      title,
      url: `/circles/${circle.slug}/conversation/${post.id}`,
    };
  }).pipe(TestRuntime.runPromise);

interface UpdateTestPostContentOptions {
  post: Pick<TestPost, "id">;
  content: JSONContent;
}

export const updateTestPostContent = ({ post, content }: UpdateTestPostContentOptions) =>
  Effect.gen(function* () {
    const db = yield* PrismaService;

    yield* db.teamMessageBoardPost.update({ where: { id: post.id }, data: { content } });
  }).pipe(TestRuntime.runPromise);

interface CreateCommentThreadOptions {
  authorMemberId: string;
  post: Pick<TestPost, "id">;
  rootContent?: string;
  rootContentJson?: JSONContent;
  subreplyContent?: string;
}

export const createCommentThread = async ({
  authorMemberId,
  post,
  rootContent = `E2E comment ${shortId()}`,
  rootContentJson,
  subreplyContent = `E2E thread reply ${shortId()}`,
}: CreateCommentThreadOptions) =>
  Effect.gen(function* () {
    const db = yield* PrismaService;

    const postRow = yield* db.teamMessageBoardPost
      .findUnique({ where: { id: post.id }, select: { teamId: true } })
      .pipe(Effect.andThen(Option.fromNullable));
    const teamMember = yield* db.teamMember
      .findFirst({ where: { memberId: authorMemberId, teamId: postRow.teamId } })
      .pipe(Effect.andThen(Option.fromNullable));
    const rootCreatedAtMillis = yield* Clock.currentTimeMillis;
    const rootId = createId();
    const subreplyId = createId();
    const rootCreatedAt = new Date(rootCreatedAtMillis);
    const subreplyCreatedAt = new Date(rootCreatedAtMillis + 1);
    const rootEventId = createUlid(rootCreatedAtMillis);
    const subreplyEventId = createUlid(rootCreatedAtMillis + 1);
    const rootSortPath = buildSortPath(null, rootEventId);

    yield* db.$transaction(
      Effect.gen(function* () {
        yield* db.teamMessageBoardPostComment.create({
          data: {
            authorId: authorMemberId,
            content: rootContentJson ?? textDocument(rootContent),
            createdAt: rootCreatedAt,
            id: rootId,
            postId: post.id,
            updatedAt: rootCreatedAt,
          },
        });
        yield* db.teamMessageBoardPostEvent.create({
          data: {
            id: rootEventId,
            parentId: null,
            replyId: rootId,
            rootPostId: post.id,
            sortPath: rootSortPath,
          },
        });
        yield* db.teamMessageBoardPostComment.create({
          data: {
            authorId: authorMemberId,
            content: textDocument(subreplyContent),
            createdAt: subreplyCreatedAt,
            id: subreplyId,
            postId: post.id,
            repliesToId: rootId,
            updatedAt: subreplyCreatedAt,
          },
        });
        yield* db.teamMessageBoardPostEvent.create({
          data: {
            id: subreplyEventId,
            parentId: rootEventId,
            replyId: subreplyId,
            rootPostId: post.id,
            sortPath: buildSortPath(rootSortPath, subreplyEventId),
          },
        });
        yield* db.teamMessageBoardPostSubscriber.create({
          data: {
            id: createId(),
            lastSeenReplyId: rootId,
            lastSeenReplyTime: rootCreatedAt,
            notificationPreference: "muted",
            postId: post.id,
            teamMemberId: teamMember.id,
          },
        });
        yield* db.teamMessageBoardPostCommentThreadSubscriber.create({
          data: {
            commentId: rootId,
            id: createId(),
            lastSeenSubreplyId: subreplyId,
            lastSeenSubreplyTime: subreplyCreatedAt,
            notificationsMuted: true,
            teamMemberId: teamMember.id,
          },
        });
        yield* adjustPostCounts({ postId: post.id, commentDelta: 2, eventDelta: 2 });
      }),
    );

    return {
      rootReply: { content: rootContent, id: rootId },
      subreply: { content: subreplyContent, id: subreplyId },
    };
  }).pipe(TestRuntime.runPromise);

interface CreatePostRepliesOptions {
  authorMemberId: string;
  post: Pick<TestPost, "id">;
  contents: readonly string[];
}

export const createPostReplies = ({ authorMemberId, post, contents }: CreatePostRepliesOptions) =>
  Effect.gen(function* () {
    const db = yield* PrismaService;

    const now = yield* Clock.currentTimeMillis;
    const replies = contents.map((content, index) => ({
      id: createId(),
      eventId: createUlid(now + index),
      createdAt: new Date(now + index),
      content,
    }));

    yield* db.$transaction(
      Effect.gen(function* () {
        yield* db.teamMessageBoardPostComment.createMany({
          data: replies.map(({ id, createdAt, content }) => ({
            id,
            authorId: authorMemberId,
            content: textDocument(content),
            createdAt,
            updatedAt: createdAt,
            postId: post.id,
          })),
        });
        yield* db.teamMessageBoardPostEvent.createMany({
          data: replies.map(({ id, eventId }) => ({
            id: eventId,
            parentId: null,
            replyId: id,
            rootPostId: post.id,
            sortPath: buildSortPath(null, eventId),
          })),
        });
        yield* adjustPostCounts({
          postId: post.id,
          commentDelta: replies.length,
          eventDelta: replies.length,
        });
      }),
    );

    return replies;
  }).pipe(TestRuntime.runPromise);

interface CreateThreadRepliesOptions {
  authorMemberId: string;
  post: Pick<TestPost, "id">;
  rootReplyId: string;
  contents: readonly string[];
}

export const createThreadReplies = ({
  authorMemberId,
  post,
  rootReplyId,
  contents,
}: CreateThreadRepliesOptions) =>
  Effect.gen(function* () {
    const db = yield* PrismaService;

    const rootEvent = yield* db.teamMessageBoardPostEvent
      .findFirst({ where: { rootPostId: post.id, replyId: rootReplyId, parentId: null } })
      .pipe(Effect.andThen(Option.fromNullable));
    const now = yield* Clock.currentTimeMillis;
    const replies = contents.map((content, index) => ({
      id: createId(),
      eventId: createUlid(now + index),
      createdAt: new Date(now + index),
      content,
    }));

    yield* db.$transaction(
      Effect.gen(function* () {
        yield* db.teamMessageBoardPostComment.createMany({
          data: replies.map(({ id, createdAt, content }) => ({
            id,
            authorId: authorMemberId,
            content: textDocument(content),
            createdAt,
            updatedAt: createdAt,
            postId: post.id,
            repliesToId: rootReplyId,
          })),
        });
        yield* db.teamMessageBoardPostEvent.createMany({
          data: replies.map(({ id, eventId }) => ({
            id: eventId,
            parentId: rootEvent.id,
            replyId: id,
            rootPostId: post.id,
            sortPath: buildSortPath(rootEvent.sortPath, eventId),
          })),
        });
        yield* adjustPostCounts({
          postId: post.id,
          commentDelta: replies.length,
          eventDelta: replies.length,
        });
      }),
    );

    return replies;
  }).pipe(TestRuntime.runPromise);

interface CreateTestTopCommentersOptions {
  memberIds: readonly string[];
  post: Pick<TestPost, "id">;
}

/**
 * Writes the top-commenter ranking the recompute job normally denormalizes after replies land.
 * Use it when a surface reads the ranking but the test does not need the job itself.
 */
export const createTestTopCommenters = async ({
  memberIds,
  post,
}: CreateTestTopCommentersOptions) =>
  Effect.gen(function* () {
    const db = yield* PrismaService;

    yield* db.teamMessageBoardPostTopCommenter.createMany({
      data: memberIds.map((memberId, rank) => ({
        id: createId(),
        memberId,
        postId: post.id,
        rank,
      })),
    });

    return { memberIds };
  }).pipe(TestRuntime.runPromise);

interface CreateTestPostDecisionOptions {
  post: Pick<TestPost, "id">;
  resolvedByMemberId: string;
  summaryText?: string;
  titleText?: string;
  document?: JSONContent;
  participantMemberIds?: readonly string[];
  commentCountAtResolve?: number;
  resolutionNote?: JSONContent;
}

/**
 * Publishes a decision on a post the way the decision pipeline leaves it: a completed run, the
 * published decision, and the post pointers the decision block and nudges read.
 */
export const createTestPostDecision = async ({
  post,
  resolvedByMemberId,
  summaryText = `E2E decision summary ${shortId()}`,
  titleText = `E2E Decision ${shortId()}`,
  document,
  participantMemberIds = [],
  commentCountAtResolve,
  resolutionNote,
}: CreateTestPostDecisionOptions) =>
  Effect.gen(function* () {
    const db = yield* PrismaService;
    const decisionId = createId();
    const runId = createId();
    const candidate = yield* db.teamMessageBoardPost.findUniqueOrThrow({
      where: { id: post.id },
      select: { teamId: true },
    });

    yield* db.$transaction(
      Effect.gen(function* () {
        yield* db.$queryRaw(
          Prisma.sql`SELECT "id" FROM "Team" WHERE "id" = ${candidate.teamId} FOR UPDATE`,
        );
        yield* db.$queryRaw(
          Prisma.sql`SELECT "id" FROM "TeamMessageBoardPost" WHERE "id" = ${post.id} FOR UPDATE`,
        );

        const postRow = yield* db.teamMessageBoardPost
          .findUnique({ where: { id: post.id }, select: postCountsSelect })
          .pipe(Effect.andThen(Option.fromNullable));

        yield* db.teamMessageBoardPostDecisionRun.create({
          data: {
            commentCountAtResolve: commentCountAtResolve ?? postCounts(postRow).commentCount,
            resolutionNote,
            completedAt: new Date(),
            id: runId,
            postId: post.id,
            requestedByMemberId: resolvedByMemberId,
            status: "published",
          },
        });
        const decision = yield* db.teamMessageBoardPostDecision.create({
          data: {
            document: document ?? textDocument(summaryText),
            id: decisionId,
            postId: post.id,
            resolvedById: resolvedByMemberId,
            sourceRunId: runId,
            summaryText,
            titleText,
            participants: {
              create: participantMemberIds.map((memberId, rank) => ({
                memberId,
                rank,
                role: "contributor",
              })),
            },
          },
        });
        yield* db.teamMessageBoardPostDecisionRun.update({
          where: { id: runId },
          data: { resultDecisionId: decisionId },
        });
        yield* db.teamMessageBoardPost.update({
          where: { id: post.id },
          data: { currentDecisionId: decisionId, latestDecisionRunId: runId },
        });
        yield* adjustPostCounts({ postId: post.id, commentDelta: 0, eventDelta: 1 });
        const eventId = deterministicUlid(
          decision.createdAt.getTime(),
          `post-resolved:${decision.id}`,
        );
        yield* db.teamMessageBoardPostEvent.create({
          data: {
            id: eventId,
            kind: "postResolved",
            rootPostId: post.id,
            sortPath: eventId,
            decisionId,
            actorMemberId: resolvedByMemberId,
          },
        });
        yield* db.teamMessageBoardActivity.create({
          data: {
            id: eventId,
            createdAt: decision.createdAt,
            teamId: candidate.teamId,
            postId: post.id,
            actorId: resolvedByMemberId,
          },
        });
        yield* db.teamMessageBoardEvent.updateMany({
          where: {
            postId: post.id,
            OR: [{ activitySortPath: null }, { activitySortPath: { lt: eventId } }],
          },
          data: { activitySortPath: eventId },
        });
        yield* advanceTeamHead({ teamId: candidate.teamId, activityId: eventId });
      }),
    );

    return { decisionId, runId, titleText };
  }).pipe(TestRuntime.runPromise);

interface SetTestMemberCreatedAtOptions {
  daysAgo: number;
  memberId: string;
}

export const setTestMemberSetupChecklistCompleted = (memberId: string, completedAt: Date | null) =>
  Effect.gen(function* () {
    const db = yield* PrismaService;
    yield* db.member.update({
      where: { id: memberId },
      data: { setupChecklistCompletedAt: completedAt },
    });
  }).pipe(TestRuntime.runPromise);

/** Backdates a member so age-gated surfaces treat them as an established teammate. */
export const setTestMemberCreatedAt = async ({
  daysAgo,
  memberId,
}: SetTestMemberCreatedAtOptions) =>
  Effect.gen(function* () {
    const db = yield* PrismaService;
    const createdAt = new Date(Date.now() - Duration.toMillis(Duration.days(daysAgo)));

    yield* db.member.update({ where: { id: memberId }, data: { createdAt } });

    return { createdAt, memberId };
  }).pipe(TestRuntime.runPromise);

interface TestUserInfo {
  email?: string;
  firstName?: string;
  lastName?: string;
  organizationId?: string;
  role?: Member["role"];
  subtitle?: string;
}

/**
 * Creates a fresh User + Member directly via Prisma.
 *
 * Each call generates a unique email so parallel tests never share state.
 * The user has emailVerified=true so OTP login with magic code 111111 works.
 * An owner is approved to create workspaces, like every real workspace owner.
 */
export const createTestUser = async ({
  email = `e2e-${shortId()}@reintersect.com`,
  firstName = shortId(),
  lastName = shortId(),
  organizationId = REINTERSECT_ORG_ID,
  role = "member",
  subtitle,
}: TestUserInfo = {}) =>
  Effect.gen(function* () {
    const { user, deleteUser } = yield* createTestUserDirect({ email, firstName, lastName });
    const member = yield* addMemberToOrganizationEffect({
      userId: user.id,
      organizationId,
      role,
      subtitle,
    });
    yield* approveTestEmailEffect(user.email).pipe(Effect.when(() => role === "owner"));
    return {
      email: user.email,
      firstName,
      lastName,
      memberId: member.id,
      organizationId,
      userId: user.id,
      deleteUser,
    };
  }).pipe(TestRuntime.runPromise);

export const getMessageContentText = async (messageId: string) =>
  Effect.gen(function* () {
    const db = yield* PrismaService;

    const message = yield* db.memberChatMessage.findUniqueOrThrow({
      where: { id: messageId },
      select: { content: true },
    });
    return JSON.stringify(message.content);
  }).pipe(TestRuntime.runPromise);

export const getCircleKind = async (teamId: string) =>
  Effect.gen(function* () {
    const db = yield* PrismaService;

    const team = yield* db.team.findUniqueOrThrow({
      where: { id: teamId },
      select: { kind: true },
    });

    return team.kind;
  }).pipe(TestRuntime.runPromise);

export const getTestMemberProfile = async (memberId: string) =>
  Effect.gen(function* () {
    const db = yield* PrismaService;

    return yield* db.member.findUniqueOrThrow({
      where: { id: memberId },
      select: {
        subtitle: true,
        user: { select: { firstName: true, image: true, lastName: true } },
      },
    });
  }).pipe(TestRuntime.runPromise);

/**
 * Creates a fresh test user and returns an authenticated Page for them.
 */
export const getTestUser = async (browser: Browser) => {
  const user = await createTestUser();
  return { page: await loginAs(browser, user.email), ...user };
};

/**
 * Lists the download-link share ids currently minted in Redis. Diff before/after an
 * action to find the id it created — headless Chromium clipboard read-back is
 * too unreliable to recover the copied URL from the page itself.
 */
export const getDownloadLinkShareIds = async () =>
  Effect.gen(function* () {
    const redis = yield* RedisClientService;

    const keys = yield* Effect.promise(() =>
      redis.getConnection.keys("reintersect::{downloadLink}::*"),
    );
    return keys.map((key) => key.split("::").at(-1) ?? "");
  }).pipe(TestRuntime.runPromise);

const livePresenceMemberIds = (key: string) =>
  Effect.gen(function* () {
    const redis = yield* RedisClientService;
    const now = yield* Clock.currentTimeMillis;

    const entries = yield* Effect.promise(() =>
      redis.getConnection.zrange(key, 0, -1, "WITHSCORES"),
    );
    const cutoff = now - Duration.toMillis(REALTIME_ACTIVITY_VIEWING_TTL);
    const live: string[] = [];
    for (let index = 0; index < entries.length; index += 2) {
      const instance = entries[index];
      const score = Number(entries[index + 1]);
      if (instance && score >= cutoff) live.push(instance.split(":", 1)[0] ?? "");
    }

    return live;
  }).pipe(TestRuntime.runPromise);

export const getLiveAgentViewingMemberIds = async (conversationId: string) =>
  livePresenceMemberIds(agentConversationViewingRedisKey(conversationId));

export const getLiveAgentTypingMemberIds = async (conversationId: string) =>
  livePresenceMemberIds(agentConversationTypingRedisKey(conversationId));

export const getLiveCircleChatViewingMemberIds = async (teamId: string) =>
  livePresenceMemberIds(circleChatViewingRedisKey(teamId));

export const getLiveDmViewingMemberIds = async (memberIdA: string, memberIdB: string) =>
  livePresenceMemberIds(messageViewingRedisKey(memberIdA, memberIdB));

const setWorkspaceTrialDaysRemainingEffect = Effect.fn("setWorkspaceTrialDaysRemaining")(function* (
  organizationId: string,
  days: number,
) {
  const db = yield* PrismaService;
  const trialEnd = new Date(Date.now() + Duration.toMillis(Duration.days(days)));

  yield* db.subscription.updateMany({
    where: { referenceId: organizationId, status: "trialing" },
    data: { trialEnd, periodEnd: trialEnd, updatedAt: new Date() },
  });

  return { organizationId, trialEnd };
});

const setWorkspaceTrialDaysRemaining = async (organizationId: string, days: number) =>
  setWorkspaceTrialDaysRemainingEffect(organizationId, days).pipe(TestRuntime.runPromise);

const SEEDED_RUNNING_CONVERSATIONS = [
  { id: "ltcvresponding", ongoingStreamId: "ltcvstreamresponding", hasError: false },
  { id: "ltcvrespondingfailed", ongoingStreamId: "ltcvstreamboth", hasError: true },
];
const SEEDED_GENERATION_HEARTBEAT_TTL = Duration.minutes(5);

export const restoreSeededRunningConversations = () =>
  Effect.gen(function* () {
    const redis = yield* RedisClientService;

    const heartbeatAt = new Date();

    yield* Effect.forEach(
      SEEDED_RUNNING_CONVERSATIONS,
      ({ id, ongoingStreamId }) =>
        redis.set(`generation:heartbeat:${id}:${ongoingStreamId}`, String(heartbeatAt.getTime()), {
          expire: SEEDED_GENERATION_HEARTBEAT_TTL,
        }),
      { discard: true },
    );

    yield* Effect.forEach(
      SEEDED_RUNNING_CONVERSATIONS,
      ({ id, ...state }) => updateConversationState({ conversationId: id, data: state }),
      { discard: true },
    );
  }).pipe(TestRuntime.runPromise);

export const setUserWorkspaceTrialDaysRemaining = async (email: string, days: number) =>
  Effect.gen(function* () {
    const db = yield* PrismaService;
    const user = yield* db.user
      .findUnique({ where: { email }, include: { members: { orderBy: { createdAt: "desc" } } } })
      .pipe(Effect.andThen(Option.fromNullable));
    const member = yield* Option.fromNullable(user.members[0]);

    return yield* setWorkspaceTrialDaysRemainingEffect(member.organizationId, days);
  }).pipe(TestRuntime.runPromise);

export const markWorkspaceStripeSubscriptionActive = async (organizationId: string) =>
  Effect.gen(function* () {
    const db = yield* PrismaService;
    const redis = yield* RedisClientService;

    const now = new Date();
    const periodEnd = new Date(now.getTime() + Duration.toMillis(Duration.days(365)));

    const checkoutSubscription = yield* db.subscription.findFirst({
      where: { referenceId: organizationId, status: { not: "trialing" } },
      orderBy: { updatedAt: "desc" },
    });

    if (checkoutSubscription) {
      yield* db.subscription.update({
        where: { id: checkoutSubscription.id },
        data: {
          billingInterval: "year",
          periodEnd,
          status: "active",
          stripeSubscriptionId: `sub_e2e_${shortId()}`,
          trialEnd: null,
          updatedAt: now,
        },
      });
    } else {
      const trialSubscription = yield* db.subscription
        .findFirst({
          where: { referenceId: organizationId, status: "trialing" },
          orderBy: { updatedAt: "desc" },
        })
        .pipe(Effect.andThen(Option.fromNullable));

      yield* db.subscription.create({
        data: {
          billingInterval: "year",
          periodEnd,
          periodStart: now,
          plan: trialSubscription.plan,
          referenceId: organizationId,
          status: "active",
          stripeCustomerId: trialSubscription.stripeCustomerId,
          stripeSubscriptionId: `sub_e2e_${shortId()}`,
        },
      });
    }

    const subsCachedKeys = yield* Effect.promise(() =>
      redis.getConnection.keys(`reintersect::{sessionData}::subsCached::*::${organizationId}`),
    );
    yield* Effect.forEach(subsCachedKeys, redis.delete, { discard: true });
    yield* redis.delete(`reintersect::{paid}::${organizationId}`);

    return { organizationId, periodEnd };
  }).pipe(TestRuntime.runPromise);

/**
 * Creates a bare user (no name, no org membership) for testing onboarding flows.
 * The user has emailVerified=true so OTP login with magic code 111111 works.
 */
export const createTestBareUser = async (email = `e2e-${shortId()}@reintersect.com`) =>
  Effect.gen(function* () {
    const db = yield* PrismaService;
    yield* db.user.create({
      data: {
        id: createId(),
        email,
        normalizedEmail: email.toLowerCase(),
        emailVerified: true,
        name: "",
      },
    });
    return { email };
  }).pipe(Effect.provide(TestPrismaLayer), Effect.runPromise);

/**
 * Creates a user with completed profile details but no workspace membership.
 */
export const createTestUserWithoutWorkspace = async ({
  email = `e2e-${shortId()}@reintersect.com`,
  firstName = shortId(),
  lastName = shortId(),
}: Omit<TestUserInfo, "organizationId" | "role"> = {}) =>
  Effect.gen(function* () {
    const { user, deleteUser } = yield* createTestUserDirect({ email, firstName, lastName });
    return { email: user.email, firstName, lastName, userId: user.id, deleteUser };
  }).pipe(TestRuntime.runPromise);

export const countTestWorkspacesByName = async (name: string) =>
  Effect.gen(function* () {
    const db = yield* PrismaService;
    return yield* db.organization.count({ where: { name } });
  }).pipe(TestRuntime.runPromise);

interface ClaimTestWorkspaceDomainInfo {
  domain: string;
  orgId: string;
}

/**
 * Claims an email domain for a workspace with auto-join enabled, writing the same
 * columns the domain onboarding step writes.
 */
export const claimTestWorkspaceDomain = async ({ domain, orgId }: ClaimTestWorkspaceDomainInfo) =>
  Effect.gen(function* () {
    const db = yield* PrismaService;
    const emailDomain = domain.trim().toLowerCase();
    const emailDomainClaimedAt = new Date();

    yield* db.organization.update({
      where: { id: orgId },
      data: { emailDomain, letUsersJoinByDomain: true, emailDomainClaimedAt },
    });

    return { domain: emailDomain, emailDomainClaimedAt, orgId };
  }).pipe(TestRuntime.runPromise);

interface CreateTestWorkspaceIntegrationRowInfo {
  installedByMemberId?: string;
  organizationId: string;
  provider?: WorkspaceIntegration["provider"];
  status?: WorkspaceIntegration["status"];
}

/**
 * Creates a workspace integration row directly via Prisma. The row carries no provider
 * credentials, so use it only for surfaces that read integration presence or status.
 */
export const createTestWorkspaceIntegrationRow = async ({
  installedByMemberId,
  organizationId,
  provider = "Github",
  status = "Active",
}: CreateTestWorkspaceIntegrationRowInfo) =>
  Effect.gen(function* () {
    const db = yield* PrismaService;
    const integration = yield* db.workspaceIntegration.create({
      data: { id: createId(), installedByMemberId, organizationId, provider, status },
    });

    return {
      deleteIntegration: () =>
        deleteTestWorkspaceIntegration(integration.id).pipe(TestRuntime.runPromise),
      id: integration.id,
      organizationId,
      provider: integration.provider,
      status: integration.status,
    };
  }).pipe(TestRuntime.runPromise);

const connectorLinkOfDetails = (details: ExternalReferenceDetails) =>
  Match.value(details).pipe(
    Match.when({ provider: "web" }, ({ identifier, url }) =>
      Option.some(connectorLinkOfTarget({ provider: "web", kind: "page", identifier, url })),
    ),
    Match.when({ provider: "reintersect" }, ({ url }) =>
      Option.map(
        Option.fromNullable(parseReintersectReferenceLocation(url)),
        connectorLinkOfTarget,
      ),
    ),
    Match.orElse(({ url }) => parseConnectorResourceUrl(url ?? "")),
  );

interface WriteTestConnectorResourceInfo {
  details: ExternalReferenceDetails;
  organizationId: string;
}

/**
 * Writes the connector record a reference chip and card read through Zero, the way a resolve or
 * a connector sync writes it. Returns the external ref the record is stored under.
 */
export const writeTestConnectorResource = async ({
  details,
  organizationId,
}: WriteTestConnectorResourceInfo) =>
  Effect.gen(function* () {
    const db = yield* PrismaService;
    const link = yield* connectorLinkOfDetails(details);
    const snapshot = snapshotOfReferenceDetails(details);
    const record = {
      url: snapshot.url,
      title: snapshot.title,
      description: snapshot.description,
      state: snapshot.state,
      authorLogin: snapshot.authorLogin,
      authorName: snapshot.authorName,
      authorAvatarUrl: snapshot.authorAvatarUrl,
      externalCreatedAt: snapshot.externalCreatedAt,
      externalUpdatedAt: snapshot.externalUpdatedAt,
      details: snapshot.details,
      syncedAt: new Date(yield* Clock.currentTimeMillis),
      goneAt: null,
    };

    yield* db.connectorResource
      .upsert({
        where: { organizationId_externalRef: { organizationId, externalRef: link.externalRef } },
        create: {
          organizationId,
          provider: link.provider,
          externalRef: link.externalRef,
          ...record,
        },
        update: record,
      })
      .pipe(retryOnDeadlock);

    return link.externalRef;
  }).pipe(TestRuntime.runPromise);

interface DeleteTestConnectorResourceInfo {
  externalRef: string;
  organizationId: string;
}

export const deleteTestConnectorResource = async ({
  externalRef,
  organizationId,
}: DeleteTestConnectorResourceInfo) =>
  Effect.gen(function* () {
    const db = yield* PrismaService;

    yield* db.connectorResource
      .deleteMany({ where: { organizationId, externalRef } })
      .pipe(retryOnDeadlock);
  }).pipe(TestRuntime.runPromise);

interface CreateTestInviteInfo {
  email: string;
  organizationId?: string;
  inviterId?: string;
  expiresAt?: number;
}
/**
 * Creates an invitation for a given email in the seeded org.
 * Returns the invite ID needed for the accept-invite URL.
 */
export const createTestInvite = async ({
  email,
  organizationId = REINTERSECT_ORG_ID,
  inviterId = BRUNO_USER_ID,
  expiresAt,
}: CreateTestInviteInfo) =>
  Effect.gen(function* () {
    const db = yield* PrismaService;
    const id = createId();
    const expiresAtDate = expiresAt
      ? new Date(expiresAt)
      : new Date(Date.now() + Duration.toMillis(Duration.days(DEFAULT_INVITE_EXPIRY_DAYS)));

    yield* db.invitation.create({
      data: {
        id,
        organizationId,
        email,
        role: "member",
        status: "pending",
        expiresAt: expiresAtDate,
        inviterId,
      },
    });

    return { id, email, organizationId, expiresAt: expiresAtDate.getTime() };
  }).pipe(TestRuntime.runPromise);

/**
 * Expires an existing invitation by setting expiresAt to the past.
 */
export const expireTestInvite = async (id: string) =>
  Effect.gen(function* () {
    const db = yield* PrismaService;
    yield* db.invitation.update({
      where: { id },
      data: { expiresAt: new Date(0) },
    });
    return { id };
  }).pipe(TestRuntime.runPromise);

export const approveTestEmail = async (email: string) =>
  approveTestEmailEffect(email).pipe(TestRuntime.runPromise);

export const approveTestDomain = async (domain: string) =>
  Effect.gen(function* () {
    const db = yield* PrismaService;
    const normalizedDomain = domain.trim().toLowerCase();

    yield* db.approvedEmailDomain.upsert({
      where: { domain: normalizedDomain },
      create: { domain: normalizedDomain },
      update: {},
    });

    return { domain: normalizedDomain };
  }).pipe(TestRuntime.runPromise);

interface CreateTestInviteCodeInfo {
  code?: string;
  expiresAt?: Date;
  maxUses?: number | null;
  organizationId?: string;
}

export const createTestInviteCode = async ({
  code,
  expiresAt,
  maxUses = 1,
  organizationId,
}: CreateTestInviteCodeInfo = {}) =>
  Effect.gen(function* () {
    const db = yield* PrismaService;
    const inviteCode = code ?? (yield* generateInviteCode);
    const settings = {
      code: inviteCode,
      expiresAt: expiresAt ?? null,
      maxUses,
      revokedAt: null,
      useCount: 0,
    };

    yield* Option.match(Option.fromNullable(organizationId), {
      onNone: () => db.inviteCode.create({ data: settings }),
      onSome: (id) =>
        db.inviteCode.upsert({
          where: { organizationId: id },
          create: { ...settings, organizationId: id },
          update: settings,
        }),
    });

    return inviteCode;
  }).pipe(TestRuntime.runPromise);

export const revokeTestInviteCode = async (code: string) =>
  Effect.gen(function* () {
    const db = yield* PrismaService;

    yield* db.inviteCode.update({ where: { code }, data: { revokedAt: new Date() } });
  }).pipe(TestRuntime.runPromise);

export const getTestReferralCode = async (organizationId: string) =>
  Effect.gen(function* () {
    const db = yield* PrismaService;
    const referral = yield* db.inviteCode
      .findUnique({ where: { organizationId }, select: { code: true } })
      .pipe(Effect.andThen(Option.fromNullable));

    return referral.code;
  }).pipe(TestRuntime.runPromise);

interface RedeemTestInviteCodeInfo {
  code: string;
  email: string;
}

export const redeemTestInviteCode = async ({ code, email }: RedeemTestInviteCodeInfo) =>
  Effect.gen(function* () {
    const db = yield* PrismaService;
    const normalizedEmail = email.toLowerCase();

    yield* db.$transaction(
      Effect.gen(function* () {
        const inviteCode = yield* db.inviteCode.update({
          where: { code },
          data: { useCount: { increment: 1 } },
          select: { id: true, organizationId: true },
        });
        const approval = {
          accepted: true,
          acceptedAt: new Date(),
          approvedVia:
            inviteCode.organizationId === null ? ("invite_code" as const) : ("referral" as const),
          inviteCodeId: inviteCode.id,
        };

        yield* db.waitlist.upsert({
          where: { email: normalizedEmail },
          create: { ...approval, email: normalizedEmail, source: "app" },
          update: approval,
        });
      }),
    );

    return { email: normalizedEmail };
  }).pipe(TestRuntime.runPromise);

/**
 * Looks up the most recent invitation for a given email.
 * Returns the invite object (id, email, organizationId, expiresAt).
 */
export const getTestInviteByEmail = async (email: string) =>
  Effect.gen(function* () {
    const db = yield* PrismaService;
    const invitation = yield* db.invitation
      .findFirst({ where: { email }, orderBy: { expiresAt: "desc" } })
      .pipe(Effect.andThen(Option.fromNullable));
    return {
      id: invitation.id,
      email: invitation.email,
      organizationId: invitation.organizationId,
      expiresAt: invitation.expiresAt.getTime(),
    };
  }).pipe(TestRuntime.runPromise);

/**
 * Formats an accept-invite URL for the dashboard.
 */
export const formatInviteUrl = (id: string, email?: string) => {
  const baseInvite = "/auth/accept-invite";
  const queryParams = new URLSearchParams();
  if (id) queryParams.set("id", id);
  if (email) queryParams.set("email", email);
  return `${baseInvite}?${queryParams.toString()}`;
};
