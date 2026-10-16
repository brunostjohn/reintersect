import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

interface VercelRoute {
  readonly src: string;
  readonly headers?: Record<string, string>;
}

const vercelConfig = JSON.parse(
  readFileSync(new URL("../../../../vercel.json", import.meta.url), "utf8"),
) as { readonly routes: ReadonlyArray<VercelRoute> };

const headersFor = (path: string): Record<string, string> =>
  Object.assign(
    {},
    ...vercelConfig.routes
      .filter((route) => new RegExp(`^${route.src}$`, "u").test(path))
      .map((route) => route.headers ?? {}),
  );

describe("CLI sign-in framing headers", () => {
  it.each(["/cli", "/cli/"])("refuses to be framed at %s", (path) => {
    expect(headersFor(path)).toMatchObject({
      "Content-Security-Policy": "frame-ancestors 'none'",
      "X-Frame-Options": "DENY",
    });
  });

  it("does not match other paths that start with cli", () => {
    expect(headersFor("/clients")).not.toHaveProperty("X-Frame-Options");
  });
});
