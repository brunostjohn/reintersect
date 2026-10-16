import type { GrantedIntegrationReference, ReferenceInstall } from "./types";
import { describe, expect, it } from "@effect/vitest";
import { Effect, Layer } from "effect";
import { IntegrationReferenceBlocks } from "./blocks";
import { IntegrationReferenceBlockInvalidError } from "./errors";
import { pushedReferenceDetails } from "./push";

const TREE = {
  type: "uiBlock" as const,
  attrs: { catalog: 1, summary: "Production deploy" },
  content: [{ type: "uiText" }],
};

const INSTALL: ReferenceInstall = {
  installId: "install_1",
  appId: "app_deploys",
  kind: "Workspace",
  organizationId: "org_1",
  app: { organizationId: "org_1", distribution: "Private" },
  verifiedDomains: [],
  references: [
    {
      kind: "deployment",
      title: "Deployment",
      searchable: false,
      hasBlock: true,
      patterns: [{ id: "deployment", pattern: "https://deploys.example.com/:team/:id" }],
    },
  ],
};

const CURRENT: GrantedIntegrationReference = {
  provider: "integration",
  appId: "app_deploys",
  kind: "deployment",
  externalId: "dpl_1",
  identifier: "app_deploys:deployment:dpl_1",
  url: "https://deploys.example.com/acme/dpl_1",
  title: "Deploy dpl_1",
  description: "Building",
  access: "granted",
  summary: "Building",
  subtitle: "acme/web",
  status: { state: "running", label: "Building" },
  block: { type: "uiBlock", attrs: { catalog: 1, summary: "Old" }, content: [] },
  blockText: "Old",
  revision: 3,
  visibility: "restricted",
};

const projecting = (valid: boolean) =>
  Layer.succeed(IntegrationReferenceBlocks, {
    project: (tree) =>
      valid
        ? Effect.succeed({ block: tree as never, text: "Production deploy", actionRefs: [] })
        : Effect.fail(new IntegrationReferenceBlockInvalidError({ reasons: ["unknownNode"] })),
  });

describe("pushedReferenceDetails", () => {
  it.effect("patches only the pushed fields, clears nulls and keeps the rest", () =>
    Effect.gen(function* () {
      const pushed = yield* pushedReferenceDetails({
        install: INSTALL,
        current: CURRENT,
        version: 4,
        fields: {
          summary: "Ready in production",
          status: { state: "success", label: "Ready" },
          subtitle: null,
          updatedAt: new Date("2026-10-04T10:00:00.000Z"),
          visibility: "public",
        },
      }).pipe(Effect.provide(projecting(true)));

      const { subtitle, ...unchanged } = CURRENT;

      expect(subtitle).toBe("acme/web");
      expect(pushed).toStrictEqual({
        ...unchanged,
        description: "Ready in production",
        summary: "Ready in production",
        status: { state: "success", label: "Ready" },
        updatedAt: "2026-10-04T10:00:00.000Z",
        revision: 4,
        visibility: "public",
      });
    }),
  );

  it.effect("replaces or clears the block and ignores a link the app's patterns do not claim", () =>
    Effect.gen(function* () {
      const replaced = yield* pushedReferenceDetails({
        install: INSTALL,
        current: CURRENT,
        version: 4,
        fields: { block: { tree: TREE, actions: {} }, url: "https://evil.example.net/x" },
      }).pipe(Effect.provide(projecting(true)));
      const cleared = yield* pushedReferenceDetails({
        install: INSTALL,
        current: CURRENT,
        version: 4,
        fields: { block: null, url: "https://deploys.example.com/acme/dpl_2" },
      }).pipe(Effect.provide(projecting(true)));
      const invalid = yield* pushedReferenceDetails({
        install: INSTALL,
        current: CURRENT,
        version: 4,
        fields: { block: { tree: TREE, actions: {} } },
      }).pipe(Effect.provide(projecting(false)));

      expect(replaced).toMatchObject({
        url: CURRENT.url,
        block: TREE,
        blockText: "Production deploy",
      });
      expect(cleared.url).toBe("https://deploys.example.com/acme/dpl_2");
      expect(cleared).toMatchObject({ revision: 4, visibility: "restricted" });
      expect("block" in cleared || "blockText" in cleared).toBe(false);
      expect("block" in invalid || "blockText" in invalid).toBe(false);
    }),
  );
});
