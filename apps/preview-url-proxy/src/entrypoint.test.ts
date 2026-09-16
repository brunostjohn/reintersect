import { expect, it, vi } from "vitest";
import { worker } from "#entrypoint";
import { CONFIG, executionContext, PUBLIC_URL } from "#fixtures";

it("resolves the platform fetch through the worker entrypoint", async () => {
  const native = vi.fn(async () => Response.json({ status: "unavailable", reason: "not_found" }));
  vi.stubGlobal("fetch", native);

  try {
    const response = await worker.fetch(new Request(PUBLIC_URL), CONFIG, executionContext());

    expect(response.status).toBe(404);
    expect(native).toHaveBeenCalledOnce();
  } finally {
    vi.unstubAllGlobals();
  }
});
