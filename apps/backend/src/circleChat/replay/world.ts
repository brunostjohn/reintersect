import type { SessionContext } from "@reintersect/zero";
import type {
  ReplayCirclePlan,
  ReplayMember,
  ReplayOptions,
  ReplayPerson,
} from "#circleChat/replay/types";
import { createId } from "@paralleldrive/cuid2";
import { type ChatScript, scriptMessages } from "@reintersect/chat-structuring";
import { PrismaService, REINTERSECT_ORG_ID } from "@reintersect/database";
import { CIRCLE_AGENT_ACTOR_ID, CIRCLE_AGENT_DISPLAY_NAME } from "@reintersect/effect/schema";
import { Array, Clock, Effect, Option } from "effect";
import { ReplayCircleConflictError, WorkspaceNotSeededError } from "#circleChat/replay/errors";
import {
  isReplayCircle,
  REPLAY_ADMIN_EMAIL,
  replayCircle,
  replayPeople,
} from "#circleChat/replay/plan";
import { runReplayMutation } from "#circleChat/replay/transaction";
import { teamServerMutators } from "#mutations/server/team";

const loadReplayAdmin = Effect.gen(function* () {
  const db = yield* PrismaService;

  const member = yield* db.member.findFirst({
    where: {
      organizationId: REINTERSECT_ORG_ID,
      user: { email: REPLAY_ADMIN_EMAIL },
      deactivated: false,
    },
    select: { id: true, organizationId: true, userId: true },
  });

  return yield* Option.match(Option.fromNullable(member), {
    onNone: () => Effect.fail(new WorkspaceNotSeededError({ email: REPLAY_ADMIN_EMAIL })),
    onSome: ({ id, organizationId, userId }) =>
      Effect.succeed<SessionContext>({ memberId: id, orgId: organizationId, userId }),
  });
});

const ensureAgentActor = Effect.gen(function* () {
  const db = yield* PrismaService;

  yield* db.actor.upsert({
    where: { id: CIRCLE_AGENT_ACTOR_ID },
    create: { id: CIRCLE_AGENT_ACTOR_ID, kind: "agent", displayName: CIRCLE_AGENT_DISPLAY_NAME },
    update: {},
  });
});

interface EnsureReplayMemberOptions {
  readonly email: string;
  readonly name: string;
  readonly orgId: string;
}

const ensureReplayMember = Effect.fn("chatReplay.ensureMember")(function* ({
  email,
  name,
  orgId,
}: EnsureReplayMemberOptions) {
  const db = yield* PrismaService;

  const user = yield* db.user.upsert({
    where: { email },
    create: { email, name, firstName: name, lastName: "", emailVerified: true },
    update: { name, firstName: name, lastName: "" },
  });
  const member = yield* db.member.upsert({
    where: { organizationId_userId: { organizationId: orgId, userId: user.id } },
    create: { organizationId: orgId, userId: user.id, role: "member" },
    update: { deactivated: false },
  });

  yield* db.actor.upsert({
    where: { id: member.id },
    create: { id: member.id, kind: "member", memberId: member.id },
    update: {},
  });

  return { memberId: member.id, orgId, userId: user.id };
});

interface PersonMemberOptions {
  readonly person: ReplayPerson;
  readonly admin: SessionContext;
}

type PersonMember = readonly [string, ReplayMember];

const memberForPerson = ({ person, admin }: PersonMemberOptions) => {
  if (person.identity.kind === "agent") return Effect.succeed(Option.none<PersonMember>());
  if (person.identity.kind === "admin") {
    return Effect.succeed(
      Option.some<PersonMember>([person.personId, { ctx: admin, name: person.name }]),
    );
  }

  return ensureReplayMember({
    email: person.identity.email,
    name: person.name,
    orgId: admin.orgId,
  }).pipe(
    Effect.map((ctx) => Option.some<PersonMember>([person.personId, { ctx, name: person.name }])),
  );
};

interface ClearReplayCircleOptions {
  readonly plan: ReplayCirclePlan;
  readonly admin: SessionContext;
  readonly options: ReplayOptions;
  readonly description: string | null;
}

const clearReplayCircle = Effect.fn("chatReplay.clearCircle")(function* ({
  plan,
  admin,
  options,
  description,
}: ClearReplayCircleOptions) {
  if (!isReplayCircle(description)) {
    return yield* new ReplayCircleConflictError({ slug: plan.slug, reason: "not_a_replay" });
  }
  if (!options.fresh) {
    return yield* new ReplayCircleConflictError({ slug: plan.slug, reason: "exists" });
  }

  yield* runReplayMutation(
    teamServerMutators.delete.effect({ args: { slug: plan.slug }, ctx: admin }),
    options.deferred,
  );
});

interface CreateReplayCircleOptions {
  readonly plan: ReplayCirclePlan;
  readonly admin: SessionContext;
  readonly options: ReplayOptions;
  readonly memberIds: ReadonlyArray<string>;
}

const createReplayCircle = Effect.fn("chatReplay.createCircle")(function* ({
  plan,
  admin,
  options,
  memberIds,
}: CreateReplayCircleOptions) {
  const db = yield* PrismaService;
  const now = yield* Clock.currentTimeMillis;

  const existing = yield* db.team.findFirst({
    where: { orgId: admin.orgId, slug: plan.slug },
    select: { description: true },
  });

  yield* Effect.transposeMapOption(Option.fromNullable(existing), ({ description }) =>
    clearReplayCircle({ plan, admin, options, description }),
  );

  const teamId = createId();

  yield* runReplayMutation(
    teamServerMutators.create.effect({
      args: {
        id: teamId,
        teamMemberId: createId(),
        slug: plan.slug,
        name: plan.name,
        emoji: plan.emoji,
        visibility: "private",
        createdAt: now,
      },
      ctx: admin,
    }),
    options.deferred,
  );
  yield* runReplayMutation(
    teamServerMutators.updateDescription.effect({
      args: { id: teamId, description: plan.description },
      ctx: admin,
    }),
    options.deferred,
  );
  yield* db.teamMember.createMany({
    data: Array.map(
      Array.filter(Array.dedupe(memberIds), (memberId) => memberId !== admin.memberId),
      (memberId) => ({ teamId, memberId, role: "member" as const }),
    ),
    skipDuplicates: true,
  });

  return teamId;
});

interface BuildReplayWorldOptions {
  readonly script: ChatScript;
  readonly options: ReplayOptions;
}

export const buildReplayWorld = Effect.fn("chatReplay.buildWorld")(function* ({
  script,
  options,
}: BuildReplayWorldOptions) {
  const people = yield* replayPeople({ script, asPersonId: options.asPersonId });
  const admin = yield* loadReplayAdmin;

  yield* ensureAgentActor;

  const members = new Map(
    Array.getSomes(yield* Effect.forEach(people, (person) => memberForPerson({ person, admin }))),
  );
  const plan = replayCircle({ script, slug: options.circleSlug });
  const teamId = yield* createReplayCircle({
    plan,
    admin,
    options,
    memberIds: Array.map(Array.fromIterable(members.values()), ({ ctx }) => ctx.memberId),
  });

  return {
    script,
    options,
    teamId,
    slug: plan.slug,
    admin,
    members,
    authors: new Map(
      Array.map(scriptMessages(script), ({ id, authorId }) => [id, authorId] as const),
    ),
  };
});
