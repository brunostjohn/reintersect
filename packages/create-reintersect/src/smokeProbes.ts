import type { Stack } from "./types";
import { sourceDirectory } from "#templates/layout";

export interface SmokeProbe {
  readonly path: string;
  readonly content: string;
  readonly tests: number;
}

const ORIGIN = "https://launch-tasks.example.com";

const manifestProbe = (stack: Stack): SmokeProbe => ({
  path: `${sourceDirectory(stack)}/manifest.smoke.test.ts`,
  tests: 1,
  content: `import { manifestOf } from "${
    stack.template === "effect" ? "@reintersect/sdk/effect/app" : "@reintersect/sdk/app"
  }";
import { expect, it } from "vitest";
import { app } from "./app";

it("builds a valid manifest", () => {
  const manifest = manifestOf(app);

  expect(manifest).toMatchObject({ slug: "launch-tasks", hosting: "${
    stack.template === "hosted" ? "reintersect" : "self"
  }" });
  expect(manifest.references.map((reference) => reference.kind)).toEqual(["task"]);
  expect(manifest.commands?.map((command) => command.name)).toEqual(["task"]);
  expect(manifest.messageActions).toEqual([
    expect.objectContaining({ id: "file-as-task", context: "conversation" }),
  ]);
});
`,
});

const NEXT_ROUTE_PROBE: SmokeProbe = {
  path: "src/reintersect/route.smoke.test.ts",
  tests: 3,
  content: `import { defineRoute, manifestOf } from "@reintersect/sdk/app";
import { expect, it } from "vitest";
import * as route from "../app/api/[[...path]]/route";
import { app } from "./app";

it("exports every method the SDK router serves", () => {
  expect(Object.keys(route).sort()).toEqual([
    "DELETE",
    "GET",
    "HEAD",
    "OPTIONS",
    "PATCH",
    "POST",
    "PUT",
  ]);
});

it("hands /api/reintersect to the delivery router", async () => {
  const response = await route.POST(
    new Request("${ORIGIN}/api/reintersect", {
      method: "POST",
      headers: { "webhook-id": "msg_1", "webhook-timestamp": "1", "webhook-signature": "v1,AAAA" },
      body: "{}",
    }),
  );
  const body = await response.json();

  expect(response.status).not.toBe(404);
  expect(body.error.code).not.toBe("not_found");
});

it("roots app routes and MCP at /api, inside the catch-all", async () => {
  const withRoute = app.addRoute(
    defineRoute({ method: "GET", path: "/health", handler: () => new Response("ok") }),
  );
  const health = await withRoute.fetch(new Request("${ORIGIN}/api/health"));
  const manifest = manifestOf(app.addMcp(() => new Response(null), { auth: "none" }));

  expect(await health.text()).toBe("ok");
  expect(manifest.mcp?.url).toBe("${ORIGIN}/api/mcp");
});
`,
};

export const probesFor = (stack: Stack) =>
  stack.template === "next" ? [manifestProbe(stack), NEXT_ROUTE_PROBE] : [manifestProbe(stack)];
