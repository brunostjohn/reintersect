import type { FullConfig } from "@playwright/test";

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

async function globalSetup(_config: FullConfig) {
  await waitForZeroStatus();
}

export default globalSetup;
