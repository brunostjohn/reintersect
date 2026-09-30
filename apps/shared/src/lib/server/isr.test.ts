import { describe, expect, it, vi } from "vitest";

interface IsrEnvironment {
  readonly building: boolean;
  readonly CI: string;
  readonly VERCEL: string;
  readonly SHARED_ISR_BYPASS_TOKEN: string;
}

const BYPASS_TOKEN = "b7c1d4e9f2a8b3c6d0e5f1a7b2c8d4e9";

const importIsr = ({ building, ...env }: IsrEnvironment) => {
  vi.resetModules();
  vi.doMock("$app/environment", () => ({ building, browser: false, dev: false, version: "" }));
  vi.doMock("$env/static/private", () => env);

  return import("./isr");
};

describe("shared ISR config", () => {
  it("caches for two hours, ignores the query string and carries the bypass token", async () => {
    const { SHARED_ISR_CONFIG } = await importIsr({
      building: true,
      CI: "true",
      VERCEL: "",
      SHARED_ISR_BYPASS_TOKEN: BYPASS_TOKEN,
    });

    expect(SHARED_ISR_CONFIG).toEqual({
      isr: { expiration: 7200, bypassToken: BYPASS_TOKEN, allowQuery: [] },
    });
  });

  it.each([
    { CI: "true", VERCEL: "" },
    { CI: "", VERCEL: "1" },
  ])("fails a deployment build without a real bypass token (%o)", async (deployment) => {
    await expect(
      importIsr({ building: true, ...deployment, SHARED_ISR_BYPASS_TOKEN: "short" }),
    ).rejects.toThrow(/SHARED_ISR_BYPASS_TOKEN/u);
  });

  it("turns bypass off in local development when no token is set", async () => {
    const { SHARED_ISR_CONFIG } = await importIsr({
      building: false,
      CI: "",
      VERCEL: "",
      SHARED_ISR_BYPASS_TOKEN: "",
    });

    expect(SHARED_ISR_CONFIG.isr.bypassToken).toBeUndefined();
  });

  it("keeps the recap card for thirty days with the same token and query rules", async () => {
    const { SHARED_OG_ISR_CONFIG } = await importIsr({
      building: true,
      CI: "",
      VERCEL: "1",
      SHARED_ISR_BYPASS_TOKEN: BYPASS_TOKEN,
    });

    expect(SHARED_OG_ISR_CONFIG).toEqual({
      isr: { expiration: 2_592_000, bypassToken: BYPASS_TOKEN, allowQuery: [] },
    });
  });

  it("lets browsers and unfurlers keep a rendered card for a day", async () => {
    const { withOgBrowserCache } = await importIsr({
      building: false,
      CI: "",
      VERCEL: "",
      SHARED_ISR_BYPASS_TOKEN: "",
    });

    const rendered = withOgBrowserCache(
      new Response("png", { headers: { "content-type": "image/png" } }),
    );

    expect(rendered.status).toBe(200);
    expect(rendered.headers.get("cache-control")).toBe("public, max-age=86400");
    expect(rendered.headers.get("content-type")).toBe("image/png");
    expect(await rendered.text()).toBe("png");
  });

  it.each([404, 503])("leaves a %i without a browser cache header", async (status) => {
    const { withOgBrowserCache } = await importIsr({
      building: false,
      CI: "",
      VERCEL: "",
      SHARED_ISR_BYPASS_TOKEN: "",
    });

    const response = withOgBrowserCache(new Response(null, { status }));

    expect(response.status).toBe(status);
    expect(response.headers.get("cache-control")).toBeNull();
  });

  it("lets a local production build through without a token", async () => {
    await expect(
      importIsr({ building: true, CI: "", VERCEL: "", SHARED_ISR_BYPASS_TOKEN: "" }),
    ).resolves.toHaveProperty("SHARED_ISR_CONFIG.isr.expiration", 7200);
  });
});
