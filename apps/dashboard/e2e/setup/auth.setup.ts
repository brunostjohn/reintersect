import { test as setup } from "@playwright/test";
import { createAuthenticatedSession } from "$e2e/fixtures/authSession";

const adminFile = "e2e/.auth/admin.json";
const userFile = "e2e/.auth/user.json";

setup("authenticate as admin", async ({ playwright }) => {
  const { requestContext } = await createAuthenticatedSession({
    apiRequest: playwright.request,
    email: "brunost.john@icloud.com",
  });
  await requestContext.storageState({ path: adminFile });
  await requestContext.dispose();
});

setup("authenticate as user", async ({ playwright }) => {
  const { requestContext } = await createAuthenticatedSession({
    apiRequest: playwright.request,
    email: "fabia@reintersect.com",
  });
  await requestContext.storageState({ path: userFile });
  await requestContext.dispose();
});
