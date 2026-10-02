import { expect, it, vi } from "vitest";
import { worker } from "#entrypoint";
import { AUTHORIZATION, CONFIG, CONTROL_URL, executionContext, PUBLIC_URL } from "#fixtures";

it("resolves the platform fetch through the worker entrypoint and reuses its isolate cache", async () => {
  const native = vi.fn<typeof fetch>((input) =>
    Promise.resolve(
      String(input) === CONTROL_URL ? Response.json(AUTHORIZATION) : new Response("app"),
    ),
  );
  vi.stubGlobal("fetch", native);

  try {
    const first = await worker.fetch(new Request(PUBLIC_URL), CONFIG, executionContext());
    const second = await worker.fetch(new Request(PUBLIC_URL), CONFIG, executionContext());

    expect(await first.text()).toBe("app");
    expect(await second.text()).toBe("app");
    expect(native.mock.calls.map(([input]) => String(input))).toEqual([
      CONTROL_URL,
      `${AUTHORIZATION.target.origin}/`,
      `${AUTHORIZATION.target.origin}/`,
    ]);
  } finally {
    vi.unstubAllGlobals();
  }
});
