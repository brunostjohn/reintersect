import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@reintersect/database";
import { PrismaClientService, PrismaService } from "@reintersect/database/effect";
import {
  DEFAULT_LOADTEST_OPTIONS,
  LOADTEST_ORG_ID,
  LOADTEST_ORG_SLUG,
  loadtestProfile,
  seedProfileWorkspace,
} from "@reintersect/database/seedRealistic";
import { Array, Clock, Config, Duration, Effect } from "effect";

const LOADTEST_EMAIL_DOMAIN = "@loadtest.reintersect.test";
const SUBSCRIPTION_DAYS = Duration.days(30);

const options = Config.all({
  scale: Config.number("LOADTEST_CHAT_SCALE").pipe(
    Config.withDefault(DEFAULT_LOADTEST_OPTIONS.scale),
  ),
  days: Config.integer("LOADTEST_CHAT_DAYS").pipe(
    Config.withDefault(DEFAULT_LOADTEST_OPTIONS.days),
  ),
  circles: Config.integer("LOADTEST_CHAT_CIRCLES").pipe(
    Config.withDefault(DEFAULT_LOADTEST_OPTIONS.circles),
  ),
  members: Config.integer("LOADTEST_CHAT_MEMBERS").pipe(
    Config.withDefault(DEFAULT_LOADTEST_OPTIONS.members),
  ),
  seed: Config.integer("LOADTEST_CHAT_SEED").pipe(
    Config.withDefault(DEFAULT_LOADTEST_OPTIONS.seed),
  ),
  clean: Config.boolean("LOADTEST_CLEAN").pipe(Config.withDefault(false)),
});

const removeLoadtestWorkspace = Effect.gen(function* () {
  const db = yield* PrismaService;

  const members = yield* db.member.findMany({
    where: { organizationId: LOADTEST_ORG_ID },
    select: { id: true },
  });
  const memberIds = Array.map(members, ({ id }) => id);
  const touchesMembers = {
    OR: [{ fromMemberId: { in: memberIds } }, { toMemberId: { in: memberIds } }],
  };

  yield* db.memberChatConversation.deleteMany({ where: touchesMembers });
  yield* db.memberChatMessage.deleteMany({ where: touchesMembers });
  yield* db.subscription.deleteMany({ where: { referenceId: LOADTEST_ORG_ID } });
  yield* db.organization.deleteMany({ where: { id: LOADTEST_ORG_ID } });
  yield* db.user.deleteMany({ where: { email: { endsWith: LOADTEST_EMAIL_DOMAIN } } });
});

const createLoadtestWorkspace = Effect.gen(function* () {
  const db = yield* PrismaService;
  const nowMs = yield* Clock.currentTimeMillis;

  yield* db.organization.create({
    data: {
      id: LOADTEST_ORG_ID,
      name: "Loadtest",
      slug: LOADTEST_ORG_SLUG,
      stripeCustomerId: "cus_dev_loadtest",
    },
  });
  yield* db.subscription.create({
    data: {
      plan: "cartographer",
      referenceId: LOADTEST_ORG_ID,
      stripeCustomerId: "cus_dev_loadtest",
      stripeSubscriptionId: "sub_dev_loadtest",
      status: "active",
      periodStart: new Date(nowMs - Duration.toMillis(SUBSCRIPTION_DAYS)),
      periodEnd: new Date(nowMs + Duration.toMillis(SUBSCRIPTION_DAYS)),
      cancelAtPeriodEnd: false,
      seats: 50,
    },
  });
});

const program = Effect.gen(function* () {
  const settings = yield* options;

  yield* removeLoadtestWorkspace;

  if (settings.clean) return yield* Effect.logInfo("Removed the loadtest chat workspace");

  yield* createLoadtestWorkspace;
  yield* seedProfileWorkspace(loadtestProfile(settings));
});

const db = new PrismaClient({
  adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }),
});

await program.pipe(
  Effect.provide(PrismaService.Default),
  Effect.provideService(PrismaClientService, db),
  Effect.ensuring(Effect.promise(() => db.$disconnect())),
  Effect.runPromise,
);
