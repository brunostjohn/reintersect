import { test as setup } from "@playwright/test";
import { seedSharedConnect } from "$e2e/fixtures/connectSeed";
import { seedSharedRecaps } from "$e2e/fixtures/seed";

setup("seeds the shared recaps and guest invites", async () => {
  await seedSharedRecaps();
});

setup("seeds a connected circle behind a read-only link", async () => {
  await seedSharedConnect();
});
