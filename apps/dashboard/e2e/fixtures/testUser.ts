import type { Browser } from "@playwright/test";
import { FetchHttpClient, HttpApi, HttpApiClient } from "@effect/platform";
import { createId } from "@paralleldrive/cuid2";
import { TestApi } from "@reintersect/backend/client";
import { Effect } from "effect";
import { shortId } from "$e2e/fixtures/shortId";
import { loginAs } from "$e2e/fixtures/users";

const BACKEND_URL = "http://localhost:3007";
const REINTERSECT_ORG_ID = "cmanzrqqm0000slrsjhj9jy3h";

// Build a minimal API schema containing only the Test group to prevent relying on the backend types in the importing process.
const TestApiSchema = HttpApi.make("Api").add(TestApi);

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
} = {}) => {
  await Effect.runPromise(
    HttpApiClient.make(TestApiSchema, { baseUrl: BACKEND_URL }).pipe(
      Effect.flatMap((client) =>
        client.Test.createTestMember({
          payload: { email, firstName, lastName, organizationId },
        }),
      ),
      Effect.provide(FetchHttpClient.layer),
    ),
  );

  return { email, firstName, lastName };
};

/**
 * Creates a fresh test user and returns an authenticated Page for them.
 */
export const getTestUser = async (browser: Browser) => {
  const user = await createTestUser();
  return { page: await loginAs(browser, user.email), ...user };
};
