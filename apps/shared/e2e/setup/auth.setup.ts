import { test as setup } from "@playwright/test";
import { REINTERSECT_ORG_ID } from "@reintersect/database/seedIds";
import { createAuthenticatedSession } from "$dashboard-e2e/fixtures/authSession";
import { MEMBER_EMAIL, MEMBER_STORAGE_STATE } from "$e2e/fixtures/shareData";

setup("signs in a member of the recap's circle", async ({ playwright }) => {
  const { requestContext } = await createAuthenticatedSession({
    apiRequest: playwright.request,
    email: MEMBER_EMAIL,
    expectedOrganizationId: REINTERSECT_ORG_ID,
  });

  await requestContext.storageState({ path: MEMBER_STORAGE_STATE });
  await requestContext.dispose();
});
