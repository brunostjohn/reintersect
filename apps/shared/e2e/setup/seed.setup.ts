import { test as setup } from "@playwright/test";
import { seedSharedRecaps } from "$e2e/fixtures/seed";

setup("seeds the shared recaps and guest invites", async () => {
  await seedSharedRecaps();
});
