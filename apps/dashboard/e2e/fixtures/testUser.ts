import type { Browser } from "@playwright/test";
import { FetchHttpClient, HttpApi, HttpApiClient } from "@effect/platform";
import { createId } from "@paralleldrive/cuid2";
import { TestApi } from "@reintersect/backend/client";
import { Effect } from "effect";
import { shortId } from "$e2e/fixtures/shortId";
import { loginAs } from "$e2e/fixtures/users";

const BACKEND_URL = "http://localhost:3007";
const REINTERSECT_ORG_ID = "cmanzrqqm0000slrsjhj9jy3h";
const BRUNO_USER_ID = "cmao5r0yt0000sldml15grfup";

// Build a minimal API schema containing only the Test group to prevent relying on the backend types in the importing process.
const TestApiSchema = HttpApi.make("Api").add(TestApi);

const testClient = HttpApiClient.make(TestApiSchema, { baseUrl: BACKEND_URL }).pipe(
  Effect.provide(FetchHttpClient.layer),
);

/**
 * Creates a fresh User + Member via the test-only backend endpoint.
 * Only available when the backend is running with IN_PLAYWRIGHT=true.
 *
 * Each call generates a unique email so parallel tests never share state.
 * The user has emailVerified=true so OTP login with magic code 111111 works.
 */
export const createTestUser = async ({
  email = `e2e-${createId()}@reintersect.com`,
  firstName = shortId(),
  lastName = shortId(),
  organizationId = REINTERSECT_ORG_ID,
}: {
  email?: string;
  firstName?: string;
  lastName?: string;
  organizationId?: string;
} = {}) =>
  Effect.runPromise(
    Effect.gen(function* () {
      const api = yield* testClient;
      const response = yield* api.Test.createTestMember({
        payload: { email, firstName, lastName, organizationId },
      });
      return { email: response.email, firstName, lastName };
    }),
  );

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
export const createTestBareUser = async ({
  email = `e2e-${createId()}@reintersect.com`,
}: {
  email?: string;
} = {}) =>
  Effect.runPromise(
    Effect.gen(function* () {
      const api = yield* testClient;
      const response = yield* api.Test.createTestBareUser({ payload: { email } });
      return { email: response.email };
    }),
  );

/**
 * Creates an invitation for a given email in the seeded org.
 * Returns the invite ID needed for the accept-invite URL.
 */
export const createTestInvite = async ({
  email,
  organizationId = REINTERSECT_ORG_ID,
  inviterId = BRUNO_USER_ID,
  expiresAt,
}: {
  email: string;
  organizationId?: string;
  inviterId?: string;
  expiresAt?: number;
}) =>
  Effect.runPromise(
    Effect.gen(function* () {
      const api = yield* testClient;
      const response = yield* api.Test.createTestInvite({
        payload: { email, organizationId, inviterId, expiresAt },
      });
      return {
        id: response.id,
        email: response.email,
        organizationId: response.organizationId,
        expiresAt: response.expiresAt,
      };
    }),
  );

/**
 * Expires an existing invitation by setting expiresAt to the past.
 */
export const expireTestInvite = async ({ id }: { id: string }) =>
  Effect.runPromise(
    Effect.gen(function* () {
      const api = yield* testClient;
      const response = yield* api.Test.expireTestInvite({ payload: { id } });
      return { id: response.id };
    }),
  );

/**
 * Accepts a waitlist entry by email (sets accepted=true).
 * The email must already be on the waitlist (created by auth.waitlist.add()).
 */
export const acceptTestWaitlist = async ({ email }: { email: string }) =>
  Effect.runPromise(
    Effect.gen(function* () {
      const api = yield* testClient;
      const response = yield* api.Test.acceptTestWaitlist({ payload: { email } });
      return { email: response.email };
    }),
  );

/**
 * Looks up the most recent invitation for a given email.
 * Returns the invite object (id, email, organizationId, expiresAt).
 */
export const getTestInviteByEmail = async ({ email }: { email: string }) =>
  Effect.runPromise(
    Effect.gen(function* () {
      const api = yield* testClient;
      const response = yield* api.Test.getTestInviteByEmail({ payload: { email } });
      return {
        id: response.id,
        email: response.email,
        organizationId: response.organizationId,
        expiresAt: response.expiresAt,
      };
    }),
  );

/**
 * Formats an accept-invite URL for the dashboard.
 */
export const formatInviteUrl = ({ id, email }: { id: string; email?: string }) => {
  const baseInvite = "/auth/accept-invite";
  const queryParams = new URLSearchParams();
  if (id) queryParams.set("id", id);
  if (email) queryParams.set("email", email);
  return `${baseInvite}?${queryParams.toString()}`;
};
