import { describe, expect, it, vi } from "vitest";
import { requestWorkerActivation } from "./workerActivation";

describe("requestWorkerActivation", () => {
  it("defers while another worker is installing", async () => {
    const skipWaiting = vi.fn(async () => {});

    await expect(
      requestWorkerActivation({
        registration: { installing: {} as ServiceWorker },
        skipWaiting,
      }),
    ).resolves.toBe("installing");

    expect(skipWaiting).not.toHaveBeenCalled();
  });

  it("requests activation when no worker is installing", async () => {
    const skipWaiting = vi.fn(async () => {});

    await expect(
      requestWorkerActivation({
        registration: { installing: null },
        skipWaiting,
      }),
    ).resolves.toBe("activating");

    expect(skipWaiting).toHaveBeenCalledOnce();
  });
});
