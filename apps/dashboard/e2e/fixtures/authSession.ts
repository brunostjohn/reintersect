import type { APIRequest, APIRequestContext } from "@playwright/test";

const TEST_OTP = "111111";
const E2E_BACKEND_URL = `http://127.0.0.1:${process.env.STACK_E2E_BACKEND_PORT ?? "3007"}`;
const E2E_DASHBOARD_URL = `http://127.0.0.1:${process.env.STACK_E2E_DASHBOARD_PORT ?? "5177"}`;

interface CreateAuthenticatedSessionOptions {
  apiRequest: APIRequest;
  email: string;
  expectedOrganizationId?: string;
}

interface SessionResponse {
  session?: {
    activeOrganizationId?: string | null;
  };
  user?: {
    email?: string;
  };
}

const expectSuccessfulResponse = (response: { ok: () => boolean; status: () => number }) => {
  if (!response.ok()) {
    throw new Error(`Better Auth request failed with status ${response.status()}`);
  }
};

const setActiveOrganization = async (requestContext: APIRequestContext, organizationId: string) => {
  const response = await requestContext.post("/auth/organization/set-active", {
    data: { organizationId },
  });
  expectSuccessfulResponse(response);
};

export const createAuthenticatedSession = async ({
  apiRequest,
  email,
  expectedOrganizationId,
}: CreateAuthenticatedSessionOptions) => {
  const requestContext = await apiRequest.newContext({
    baseURL: E2E_BACKEND_URL,
    extraHTTPHeaders: { Origin: E2E_DASHBOARD_URL },
  });

  const otpResponse = await requestContext.post("/auth/email-otp/send-verification-otp", {
    data: { email, type: "sign-in" },
  });
  expectSuccessfulResponse(otpResponse);

  const signInResponse = await requestContext.post("/auth/sign-in/email-otp", {
    data: { email, otp: TEST_OTP },
  });
  expectSuccessfulResponse(signInResponse);

  const sessionResponse = await requestContext.get("/auth/get-session");
  expectSuccessfulResponse(sessionResponse);

  const session: SessionResponse = await sessionResponse.json();

  if (session.user?.email !== email) {
    throw new Error("Better Auth session did not resolve the requested user");
  }

  if (expectedOrganizationId && session.session?.activeOrganizationId !== expectedOrganizationId) {
    throw new Error("Better Auth session did not select the expected workspace");
  }

  return {
    requestContext,
    setActiveOrganization: (organizationId: string) =>
      setActiveOrganization(requestContext, organizationId),
    storageState: await requestContext.storageState(),
  };
};

export const signOutAuthenticatedSession = async (requestContext: APIRequestContext) => {
  const response = await requestContext.post("/auth/sign-out");
  expectSuccessfulResponse(response);
  await requestContext.dispose();
};
