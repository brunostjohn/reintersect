import { writeFile } from "node:fs/promises";
import { PrismaService, type Subscription, type User } from "@reintersect/database";
import {
  buildProperties,
  LivePrismaLayer,
  Loops,
  type MailingListsToSet,
  resolveMailingLists,
  resolvePaidSubscriptionState,
  S3Service,
} from "@reintersect/effect/services";
import { Array, Effect, Layer, Option, pipe, Schedule } from "effect";

const args = process.argv.slice(2);
const dryRun = args.includes("--dry-run");
const outIndex = args.indexOf("--out");
const outFile = outIndex === -1 ? undefined : args[outIndex + 1];

type LoopsContactPropertyType = "string" | "number" | "boolean" | "date";

interface ExpectedLoopsProperty {
  name: string;
  type: LoopsContactPropertyType;
}

interface ExistingLoopsProperty {
  key: string;
  type: LoopsContactPropertyType;
}

const EXPECTED_LOOPS_PROPERTIES = [
  { name: "userImage", type: "string" },
  { name: "source", type: "string" },
  { name: "onWaitlist", type: "boolean" },
  { name: "isWorkspaceOwner", type: "boolean" },
  { name: "isPaying", type: "boolean" },
  { name: "plan", type: "string" },
  { name: "onboardingCompletedAt", type: "date" },
  { name: "onWaitlistAt", type: "date" },
  { name: "firstWorkspaceAt", type: "date" },
  { name: "firstPostAt", type: "date" },
  { name: "firstCircleCreatedAt", type: "date" },
  { name: "firstMemberInvitedAt", type: "date" },
  { name: "firstDmSentAt", type: "date" },
  { name: "firstReplyAt", type: "date" },
  { name: "firstSubreplyAt", type: "date" },
  { name: "firstPostReactionAt", type: "date" },
  { name: "firstCommentReactionAt", type: "date" },
  { name: "firstDmReactionAt", type: "date" },
  { name: "firstInviteAcceptedAt", type: "date" },
  { name: "firstCircleJoinedAt", type: "date" },
  { name: "firstProviderConnectedAt", type: "date" },
  { name: "firstConnectorConnectedAt", type: "date" },
  { name: "firstAgentRunAt", type: "date" },
  { name: "trialEndsAt", type: "date" },
  { name: "convertedAt", type: "date" },
  { name: "churnedAt", type: "date" },
  { name: "resubscribedAt", type: "date" },
] satisfies readonly ExpectedLoopsProperty[];

const formatPropertyList = (properties: readonly ExpectedLoopsProperty[]) =>
  properties.map(({ name, type }) => `${name}:${type}`).join(", ");

const configureLoopsProperties = Effect.fn("configureLoopsProperties")(function* () {
  const loops = yield* Loops;

  const existingProperties = yield* loops
    .getCustomProperties("all")
    .pipe(Effect.retry(Schedule.exponential(1000)));

  const existingByKey = new Map(
    existingProperties.map((property: ExistingLoopsProperty) => [property.key, property]),
  );

  const mismatchedProperties = EXPECTED_LOOPS_PROPERTIES.filter((property) => {
    const existingProperty = existingByKey.get(property.name);
    return existingProperty !== undefined && existingProperty.type !== property.type;
  });

  if (mismatchedProperties.length > 0) {
    return yield* Effect.fail(
      new Error(
        `Loops custom properties have wrong types: ${mismatchedProperties
          .map((property) => {
            const existingProperty = existingByKey.get(property.name);
            return `${property.name} is ${existingProperty?.type ?? "unknown"}, expected ${property.type}`;
          })
          .join(
            ", ",
          )}. Loops does not expose a documented API to delete or change contact property types. Delete these custom properties in the Loops UI, then rerun this script so they can be recreated with the correct types.`,
      ),
    );
  }

  const missingProperties = EXPECTED_LOOPS_PROPERTIES.filter(
    (property) => !existingByKey.has(property.name),
  );

  if (missingProperties.length === 0) {
    yield* Effect.logInfo("Loops custom properties already configured", {
      count: EXPECTED_LOOPS_PROPERTIES.length,
    });
    return;
  }

  if (dryRun) {
    yield* Effect.logInfo("Would create missing Loops custom properties", {
      properties: formatPropertyList(missingProperties),
    });
    return;
  }

  yield* Effect.logInfo("Creating missing Loops custom properties", {
    properties: formatPropertyList(missingProperties),
  });

  yield* Effect.all(
    missingProperties.map(({ name, type }) =>
      loops.createContactProperty(name, type).pipe(Effect.retry(Schedule.exponential(1000))),
    ),
    { concurrency: 1 },
  );
});

const gatherUserSnapshot = Effect.fn("gatherUserSnapshot")(function* (user: User) {
  const db = yield* PrismaService;
  const { getFileIfKey } = yield* S3Service;

  const members = yield* db.member.findMany({
    where: {
      userId: user.id,
    },
    select: {
      organizationId: true,
      role: true,
      createdAt: true,
    },
  });

  const firstPost = yield* db.teamMessageBoardPost
    .findFirst({
      where: {
        author: {
          userId: user.id,
        },
      },
      orderBy: {
        createdAt: "asc",
      },
      select: {
        createdAt: true,
      },
    })
    .pipe(Effect.map(Option.fromNullable));

  const firstCircle = yield* db.teamMember
    .findFirst({
      where: {
        role: "owner",
        member: { userId: user.id },
        team: { slug: { not: "general" } },
      },
      orderBy: {
        createdAt: "asc",
      },
      select: {
        createdAt: true,
      },
    })
    .pipe(Effect.map(Option.fromNullable));

  const firstInvite = yield* db.invitation
    .findFirst({
      where: {
        inviterId: user.id,
      },
      orderBy: {
        createdAt: "asc",
      },
      select: {
        createdAt: true,
      },
    })
    .pipe(Effect.map(Option.fromNullable));

  const firstDmSent = yield* db.memberChatMessage
    .findFirst({
      where: { fromMember: { userId: user.id } },
      orderBy: { createdAt: "asc" },
      select: { createdAt: true },
    })
    .pipe(Effect.map(Option.fromNullable));

  const firstReply = yield* db.teamMessageBoardPostComment
    .findFirst({
      where: { author: { userId: user.id }, repliesToId: null },
      orderBy: { createdAt: "asc" },
      select: { createdAt: true },
    })
    .pipe(Effect.map(Option.fromNullable));

  const firstSubreply = yield* db.teamMessageBoardPostComment
    .findFirst({
      where: { author: { userId: user.id }, repliesToId: { not: null } },
      orderBy: { createdAt: "asc" },
      select: { createdAt: true },
    })
    .pipe(Effect.map(Option.fromNullable));

  const firstPostReaction = yield* db.teamMessageBoardPostReaction
    .findFirst({
      where: { createdByTeamMember: { member: { userId: user.id } } },
      orderBy: { createdAt: "asc" },
      select: { createdAt: true },
    })
    .pipe(Effect.map(Option.fromNullable));

  const firstCommentReaction = yield* db.teamMessageBoardPostCommentReaction
    .findFirst({
      where: { createdByTeamMember: { member: { userId: user.id } } },
      orderBy: { createdAt: "asc" },
      select: { createdAt: true },
    })
    .pipe(Effect.map(Option.fromNullable));

  // MemberChatMessageReaction has no createdAt column, so approximate "first DM
  // reaction" with the earliest reacted-to message's createdAt. This is a
  // set-once "is empty" gate, so the exact instant is not important.
  const firstDmReaction = yield* db.memberChatMessageReaction
    .findFirst({
      where: { member: { userId: user.id } },
      orderBy: { message: { createdAt: "asc" } },
      select: { message: { select: { createdAt: true } } },
    })
    .pipe(Effect.map(Option.fromNullable));

  // Inviter-side "first invite accepted". Invitation has no acceptedAt, so use
  // the earliest accepted invitation's updatedAt (acceptance flips status and
  // bumps updatedAt) as the proxy.
  const firstInviteAccepted = yield* db.invitation
    .findFirst({
      where: { inviterId: user.id, status: "accepted" },
      orderBy: { updatedAt: "asc" },
      select: { updatedAt: true },
    })
    .pipe(Effect.map(Option.fromNullable));

  // "Joined a circle I didn't create": earliest non-owner membership in a
  // non-public circle. Public circles are auto-joined (general / invite
  // acceptance) so they are excluded to match the joinedCircle trigger, which
  // only fires for deliberate adds to private/connect circles.
  const firstCircleJoined = yield* db.teamMember
    .findFirst({
      where: {
        role: { not: "owner" },
        member: { userId: user.id },
        team: { visibility: { not: "public" } },
      },
      orderBy: { createdAt: "asc" },
      select: { createdAt: true },
    })
    .pipe(Effect.map(Option.fromNullable));

  const firstProviderConnected = yield* db.thirdPartyModelAuth
    .findFirst({
      where: { userId: user.id },
      orderBy: { createdAt: "asc" },
      select: { createdAt: true },
    })
    .pipe(Effect.map(Option.fromNullable));

  const firstConnectorConnected = yield* db.integrationConnection
    .findFirst({
      where: { member: { userId: user.id } },
      orderBy: { createdAt: "asc" },
      select: { createdAt: true },
    })
    .pipe(Effect.map(Option.fromNullable));

  const firstAgentRun = yield* db.memberAgentConversationAssistantMessage
    .findFirst({
      where: { triggeredBy: { userId: user.id } },
      orderBy: { createdAt: "asc" },
      select: { createdAt: true },
    })
    .pipe(Effect.map(Option.fromNullable));

  const waitlistRow = yield* db.waitlist
    .findFirst({
      where: {
        email: user.email,
      },
      select: {
        id: true,
        createdAt: true,
      },
    })
    .pipe(Effect.map(Option.fromNullable));

  const invitedRow = yield* db.invitation
    .findFirst({
      where: {
        email: user.email,
      },
      select: {
        id: true,
      },
    })
    .pipe(Effect.map(Option.fromNullable));

  const userImage = Option.fromNullable(yield* getFileIfKey({ key: user.image }));

  const ownedSubscriptions = yield* Effect.if(
    members.some((member) => member.role === "owner"),
    {
      onTrue: () =>
        db.subscription.findMany({
          where: {
            referenceId: {
              in: members
                .filter((member) => member.role === "owner")
                .map((member) => member.organizationId),
            },
          },
        }),
      onFalse: () => Effect.succeed([]),
    },
  );

  return {
    user,
    userImage,
    memberCreatedAts: members.map((member) => member.createdAt),
    isWorkspaceOwner: members.some((member) => member.role === "owner"),
    ownedSubscriptions,
    firstPostAt: Option.map(firstPost, (post) => post.createdAt).pipe(Option.getOrNull),
    firstCircleCreatedAt: Option.map(firstCircle, (circle) => circle.createdAt).pipe(
      Option.getOrNull,
    ),
    firstMemberInvitedAt: Option.map(firstInvite, (invite) => invite.createdAt).pipe(
      Option.getOrNull,
    ),
    onWaitlist: Option.isSome(waitlistRow),
    onWaitlistAt: Option.map(waitlistRow, (row) => row.createdAt).pipe(Option.getOrNull),
    wasInvited: Option.isSome(invitedRow),
    firstDmSentAt: Option.map(firstDmSent, (message) => message.createdAt).pipe(Option.getOrNull),
    firstReplyAt: Option.map(firstReply, (comment) => comment.createdAt).pipe(Option.getOrNull),
    firstSubreplyAt: Option.map(firstSubreply, (comment) => comment.createdAt).pipe(
      Option.getOrNull,
    ),
    firstPostReactionAt: Option.map(firstPostReaction, (reaction) => reaction.createdAt).pipe(
      Option.getOrNull,
    ),
    firstCommentReactionAt: Option.map(firstCommentReaction, (reaction) => reaction.createdAt).pipe(
      Option.getOrNull,
    ),
    firstDmReactionAt: Option.map(firstDmReaction, (reaction) => reaction.message.createdAt).pipe(
      Option.getOrNull,
    ),
    firstInviteAcceptedAt: Option.map(firstInviteAccepted, (invite) => invite.updatedAt).pipe(
      Option.getOrNull,
    ),
    firstCircleJoinedAt: Option.map(firstCircleJoined, (teamMember) => teamMember.createdAt).pipe(
      Option.getOrNull,
    ),
    firstProviderConnectedAt: Option.map(firstProviderConnected, (auth) => auth.createdAt).pipe(
      Option.getOrNull,
    ),
    firstConnectorConnectedAt: Option.map(
      firstConnectorConnected,
      (connection) => connection.createdAt,
    ).pipe(Option.getOrNull),
    firstAgentRunAt: Option.map(firstAgentRun, (message) => message.createdAt).pipe(
      Option.getOrNull,
    ),
  };
});

const earliest = (dates: readonly (Date | null | undefined)[]): Date | undefined =>
  dates.reduce<Date | undefined>((min, date) => {
    if (!(date instanceof Date)) return min;
    return min === undefined || date.getTime() < min.getTime() ? date : min;
  }, undefined);

const latest = (dates: readonly (Date | null | undefined)[]): Date | undefined =>
  dates.reduce<Date | undefined>((max, date) => {
    if (!(date instanceof Date)) return max;
    return max === undefined || date.getTime() > max.getTime() ? date : max;
  }, undefined);

const BILLABLE_STATUSES = ["active", "past_due"];

const isBillable = (sub: Subscription) =>
  sub.stripeSubscriptionId !== null &&
  sub.status !== null &&
  BILLABLE_STATUSES.some((s) => s === sub.status);

const terminalDate = (sub: Subscription) => sub.canceledAt ?? sub.endedAt;

const resolveSource = (onWaitlist: boolean, wasInvited: boolean) => {
  if (onWaitlist) return "waitlist" as const;
  if (wasInvited) return "invited" as const;
  return "selfOnboarded" as const;
};

const buildBackfillContact = ({
  user,
  userImage,
  memberCreatedAts,
  isWorkspaceOwner,
  ownedSubscriptions,
  firstPostAt,
  firstCircleCreatedAt,
  firstMemberInvitedAt,
  onWaitlist,
  onWaitlistAt,
  wasInvited,
  firstDmSentAt,
  firstReplyAt,
  firstSubreplyAt,
  firstPostReactionAt,
  firstCommentReactionAt,
  firstDmReactionAt,
  firstInviteAcceptedAt,
  firstCircleJoinedAt,
  firstProviderConnectedAt,
  firstConnectorConnectedAt,
  firstAgentRunAt,
}: Effect.Effect.Success<ReturnType<typeof gatherUserSnapshot>>) => {
  const onboarded = user.firstName !== null && user.lastName !== null;
  const firstWorkspaceDate = earliest(memberCreatedAts);
  const onboardingCompletedAt = onboarded
    ? (firstWorkspaceDate ?? user.createdAt).toISOString()
    : undefined;

  const paidState = resolvePaidSubscriptionState(ownedSubscriptions);
  const convertedAt = earliest(
    ownedSubscriptions.filter(isBillable).map((sub) => sub.createdAt),
  )?.toISOString();

  const nowMs = Date.now();
  const trialEndsAt = earliest(
    ownedSubscriptions
      .filter((sub) => sub.status === "trialing")
      .map((sub) => sub.trialEnd)
      .filter((date): date is Date => date instanceof Date && date.getTime() > nowMs),
  )?.toISOString();

  const churnedAt =
    paidState.hadRealSubscription && !paidState.isPaid
      ? latest(ownedSubscriptions.map(terminalDate))?.toISOString()
      : undefined;

  const properties = buildProperties(
    {
      userImage: userImage.pipe(Option.getOrUndefined),
      firstName: user.firstName ?? undefined,
      lastName: user.lastName ?? undefined,
      source: resolveSource(onWaitlist, wasInvited),
      onboardingCompletedAt,
      onWaitlistAt: onWaitlistAt?.toISOString(),
      firstWorkspaceAt: firstWorkspaceDate?.toISOString(),
      firstPostAt: firstPostAt?.toISOString(),
      firstCircleCreatedAt: firstCircleCreatedAt?.toISOString(),
      firstMemberInvitedAt: firstMemberInvitedAt?.toISOString(),
      firstDmSentAt: firstDmSentAt?.toISOString(),
      firstReplyAt: firstReplyAt?.toISOString(),
      firstSubreplyAt: firstSubreplyAt?.toISOString(),
      firstPostReactionAt: firstPostReactionAt?.toISOString(),
      firstCommentReactionAt: firstCommentReactionAt?.toISOString(),
      firstDmReactionAt: firstDmReactionAt?.toISOString(),
      firstInviteAcceptedAt: firstInviteAcceptedAt?.toISOString(),
      firstCircleJoinedAt: firstCircleJoinedAt?.toISOString(),
      firstProviderConnectedAt: firstProviderConnectedAt?.toISOString(),
      firstConnectorConnectedAt: firstConnectorConnectedAt?.toISOString(),
      firstAgentRunAt: firstAgentRunAt?.toISOString(),
      isWorkspaceOwner: isWorkspaceOwner ? true : undefined,
      isPaying: paidState.hadRealSubscription ? paidState.isPaid : undefined,
      plan: paidState.plan ?? undefined,
      convertedAt,
      trialEndsAt,
      churnedAt,
    },
    { dropEmpty: true },
  );

  const lists: MailingListsToSet = {};
  if (onboarded) lists.productUpdates = true;
  if (isWorkspaceOwner) lists.workspaceUpdates = true;
  if (onWaitlist) lists.waitlist = true;

  return { properties, mailingLists: resolveMailingLists(lists) };
};

const processUser = Effect.fn("processUser")(function* (user: User) {
  const loops = yield* Loops;

  const snapshot = yield* gatherUserSnapshot(user);
  const contact = buildBackfillContact(snapshot);

  if (!dryRun) {
    yield* loops
      .updateContact({
        userId: user.id,
        email: user.email,
        properties: contact.properties,
        mailingLists: contact.mailingLists,
      })
      .pipe(Effect.retry(Schedule.exponential(1000)));
  }

  return contact;
});

const failedIds = await Effect.gen(function* () {
  const db = yield* PrismaService;

  yield* configureLoopsProperties();

  const users = yield* db.user.findMany({});

  yield* Effect.logInfo("Found users to backfill", { count: users.length });

  const processedTasks = pipe(
    users,
    Array.map((user) =>
      processUser(user).pipe(
        Effect.map((contact) => ({ status: "succeeded", userId: user.id, contact }) as const),
        Effect.catchAll((error) =>
          Effect.logError("Failed to backfill user", { userId: user.id, error }).pipe(
            Effect.as({ status: "failed", userId: user.id } as const),
          ),
        ),
      ),
    ),
  );

  const results = yield* Effect.all(processedTasks, { concurrency: 5 });

  const payloads = pipe(
    results,
    Array.map(
      (r) =>
        r.status === "succeeded" && {
          userId: r.userId,
          properties: r.contact.properties,
          mailingLists: r.contact.mailingLists,
        },
    ),
    Array.filter((r) => !!r),
  );

  const failedUserIds = pipe(
    results,
    Array.map((r) => r.status === "failed" && r.userId),
    Array.filter((r): r is string => !!r),
  );

  yield* Effect.logInfo("Loops backfill complete", {
    mode: dryRun ? "dry-run" : "live",
    processed: results.length,
    succeeded: payloads.length,
    failed: failedUserIds.length,
  });

  if (!dryRun) {
    if (failedUserIds.length > 0) {
      yield* Effect.logError("Some users failed to backfill", { failedUserIds });
    }

    return failedUserIds.length;
  }

  const propertyCoverage = pipe(
    payloads,
    Array.reduce({} as Record<string, number>, (acc, p) =>
      pipe(
        Object.keys(p.properties),
        Array.forEach((key) => {
          acc[key] = (acc[key] ?? 0) + 1;
        }),
        () => acc,
      ),
    ),
  );

  yield* Effect.logInfo("Dry-run statistics", {
    onboarded: payloads.filter((payload) => payload.properties.onboardingCompletedAt != null)
      .length,
    workspaceOwners: payloads.filter((payload) => payload.properties.isWorkspaceOwner === true)
      .length,
    paying: payloads.filter((payload) => payload.properties.isPaying === true).length,
    trialing: payloads.filter((payload) => payload.properties.trialEndsAt != null).length,
    propertyCoverage,
  });

  if (!outFile) {
    if (failedUserIds.length > 0) {
      yield* Effect.logError("Some users failed to backfill", { failedUserIds });
    }

    return failedUserIds.length;
  }

  const jsonl = payloads.map((payload) => JSON.stringify(payload)).join("\n");
  yield* Effect.promise(() => writeFile(outFile, `${jsonl}\n`));
  yield* Effect.logInfo("Wrote payload export", { outFile, count: payloads.length });

  if (failedUserIds.length > 0) {
    yield* Effect.logError("Some users failed to backfill", { failedUserIds });
  }

  return failedUserIds.length;
}).pipe(
  Effect.onError((e) => Effect.logError("Failed to run script", { cause: e })),
  Effect.provide(
    Layer.mergeAll(
      PrismaService.Default.pipe(Layer.provide(LivePrismaLayer)),
      S3Service.Default,
      Loops.Default,
    ),
  ),
  Effect.scoped,
  Effect.runPromise,
);

if (failedIds > 0) {
  process.exitCode = 1;
}
