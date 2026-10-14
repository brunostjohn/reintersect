import { test as setup } from "@playwright/test";
import { seedSharedConnectChat } from "$e2e/fixtures/connectChatSeed";
import { seedSharedConnect } from "$e2e/fixtures/connectSeed";
import { seedSharedPublicLinks } from "$e2e/fixtures/publicLinkSeed";
import { seedSharedRecaps } from "$e2e/fixtures/seed";

setup("seeds the shared recaps and guest invites", async () => {
  await seedSharedRecaps();
});

setup("seeds a connected circle behind a read-only link", async () => {
  await seedSharedConnect();
});

setup("seeds a connected chat circle behind a read-only link", async () => {
  await seedSharedConnectChat();
});

setup("seeds a public link for a post, a decision and an agent chat", async () => {
  await seedSharedPublicLinks();
});
