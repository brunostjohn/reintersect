import type { Browser } from "@playwright/test";
import type { Member } from "@reintersect/database";
import { createId } from "@paralleldrive/cuid2";
import { PrismaPg } from "@prisma/adapter-pg";
import {
  BRUNO_USER_ID,
  PrismaClient,
  PrismaClientService,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { Duration, Effect, Layer, Option } from "effect";
import { shortId } from "$e2e/fixtures/shortId";
import { loginAs } from "$e2e/fixtures/users";

if (!process.env.DATABASE_URL) {
  throw new Error("DATABASE_URL is not set — is playwright.config.ts loaded?");
}

const adapter = new PrismaPg({ connectionString: process.env.DATABASE_URL });

const TestPrismaLayer = PrismaService.Default.pipe(
  Layer.provide(Layer.succeed(PrismaClientService, new PrismaClient({ adapter }))),
);
const DEFAULT_INVITE_EXPIRY_DAYS = 7;

const createTestUserDirect = Effect.fn("createTestUser")(function* ({
  email,
  firstName,
  lastName,
}) {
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

      return { user, deleteUser: () => db.user.delete({ where: { id: user.id } }) };
    }),
  );
});

interface AddMemberToOrganizationInfo {
  userId: string;
  organizationId: string;
  role?: Member["role"];
}

const addMemberToOrganizationEffect = Effect.fn("AddMemberToOrganization")(function* ({
  userId,
  organizationId,
  role = "member",
}: AddMemberToOrganizationInfo) {
  const db = yield* PrismaService;
  return yield* db.member.create({ data: { userId, organizationId, role } });
});

export const addMemberToOrganization = async (info: AddMemberToOrganizationInfo) =>
  addMemberToOrganizationEffect(info).pipe(Effect.provide(TestPrismaLayer), Effect.runPromise);

interface TestWorkspaceInfo {
  name?: string;
  slug?: string;
}

/**
 * Creates a new Organization directly via Prisma.
 * Returns the org info and a cleanup function to delete it.
 */
export const createTestWorkspace = async ({
  name = `E2E Workspace ${shortId()}`,
  slug = `e2e-ws-${shortId()}`.toLowerCase(),
}: TestWorkspaceInfo = {}) =>
  Effect.gen(function* () {
    const db = yield* PrismaService;
    const org = yield* db.organization.create({
      data: { id: createId(), name, slug },
    });
    return {
      id: org.id,
      name: org.name,
      slug: org.slug,
      deleteWorkspace: () => db.organization.delete({ where: { id: org.id } }),
    };
  }).pipe(Effect.provide(TestPrismaLayer), Effect.runPromise);

interface TestUserInfo {
  email?: string;
  firstName?: string;
  lastName?: string;
  organizationId?: string;
}

/**
 * Creates a fresh User + Member directly via Prisma.
 *
 * Each call generates a unique email so parallel tests never share state.
 * The user has emailVerified=true so OTP login with magic code 111111 works.
 */
export const createTestUser = async ({
  email = `e2e-${createId()}@reintersect.com`,
  firstName = shortId(),
  lastName = shortId(),
  organizationId = REINTERSECT_ORG_ID,
}: TestUserInfo = {}) =>
  Effect.gen(function* () {
    const { user, deleteUser } = yield* createTestUserDirect({ email, firstName, lastName });
    yield* addMemberToOrganizationEffect({ userId: user.id, organizationId });
    return { email: user.email, firstName, lastName, organizationId, userId: user.id, deleteUser };
  }).pipe(Effect.provide(TestPrismaLayer), Effect.runPromise);

/**
 * Creates a fresh test user and returns an authenticated Page for them.
 */
export const getTestUser = async (browser: Browser) => {
  const user = await createTestUser();
  return { page: await loginAs(browser, user.email), ...user };
};

/**
 * Creates a bare user (no name, no org membership) for testing onboarding flows.
 * The user has emailVerified=true so OTP login with magic code 111111 works.
 */
export const createTestBareUser = async (email = `e2e-${createId()}@reintersect.com`) =>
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
  }).pipe(Effect.provide(TestPrismaLayer), Effect.runPromise);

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
  }).pipe(Effect.provide(TestPrismaLayer), Effect.runPromise);

/**
 * Accepts a waitlist entry by email (sets accepted=true).
 * The email must already be on the waitlist (created by auth.waitlist.add()).
 */
export const acceptTestWaitlist = async (email: string) =>
  Effect.gen(function* () {
    const normalizedEmail = email.toLowerCase();
    const db = yield* PrismaService;
    const waitlist = yield* db.waitlist
      .findFirst({ where: { email: normalizedEmail } })
      .pipe(Effect.andThen(Option.fromNullable));
    yield* db.waitlist.update({
      where: { id: waitlist.id },
      data: { accepted: true, acceptedAt: new Date(), updatedAt: new Date() },
    });
    return { email };
  }).pipe(Effect.provide(TestPrismaLayer), Effect.runPromise);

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
  }).pipe(Effect.provide(TestPrismaLayer), Effect.runPromise);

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
