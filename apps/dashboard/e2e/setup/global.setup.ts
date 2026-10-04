import type { FullConfig } from "@playwright/test";
import { startFakeDiscord } from "$e2e/fakeDiscord/server";
import { startFakeSlack } from "$e2e/fakeSlack/server";

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

const waitForZeroStatus = async () => {
  try {
    const response = await fetch(
      `${process.env.ZERO_CACHE_URL ?? "http://localhost:4747"}/keepalive`,
    );
    if (!response.ok) {
      await sleep(1000);
      return waitForZeroStatus();
    }
    return response.ok;
  } catch {
    await sleep(1000);
    return waitForZeroStatus();
  }
};

const startConfiguredFakeSlack = () => {
  const baseUrl = process.env.SLACK_API_BASE_URL;

  return baseUrl ? startFakeSlack(Number(new URL(baseUrl).port)) : Promise.resolve(undefined);
};

const startConfiguredFakeDiscord = () => {
  const baseUrl = process.env.DISCORD_API_BASE_URL;

  return baseUrl ? startFakeDiscord(Number(new URL(baseUrl).port)) : Promise.resolve(undefined);
};

async function globalSetup(_config: FullConfig) {
  const fakeSlack = await startConfiguredFakeSlack();
  const fakeDiscord = await startConfiguredFakeDiscord();
  await waitForZeroStatus();

  return async () => {
    await fakeSlack?.close();
    await fakeDiscord?.close();
  };
}

export default globalSetup;
