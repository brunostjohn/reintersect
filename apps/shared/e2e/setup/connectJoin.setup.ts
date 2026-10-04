import { test as setup } from "@playwright/test";
import { seedSharedConnectJoin } from "$e2e/fixtures/connectJoinSeed";

setup("seeds Connect invites that are open, expired and already used", async () => {
  await seedSharedConnectJoin();
});
