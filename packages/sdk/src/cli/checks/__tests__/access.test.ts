import type { ReintersectAppManifest } from "@reintersect/api/apps";
import type { PublishedManifestRequest } from "#cli/checks/escalation";
import { describe, expect, it } from "@effect/vitest";
import { createReintersectApp } from "@reintersect/sdk/app";
import { Effect, Layer, Option } from "effect";
import {
  CredentialsLive,
  memoryFileSystem,
  PathLive,
  signedInEnvironment,
  testEnvironment,
} from "#cli/__tests__/fixtures";
import { escalationFindings, PublishedManifests } from "#cli/checks/escalation";
import { iconFindings } from "#cli/checks/icons";
import { goodApp, Iconic } from "./fixtures";
import { checkInput, codes } from "./support";

const cliLayer = (environment: ReturnType<typeof testEnvironment>) =>
  CredentialsLive.pipe(
    Layer.provideMerge(Layer.mergeAll(environment, memoryFileSystem(new Map()), PathLive)),
  );

const nextManifest = Option.getOrThrow(checkInput(goodApp).app.manifest);

const publishedAs = (
  manifest: Option.Option<ReintersectAppManifest>,
  seen: Array<PublishedManifestRequest>,
) => ({
  latest: (request: PublishedManifestRequest) =>
    Effect.sync(() => {
      seen.push(request);
      return manifest;
    }),
});

const withAppId = { ...checkInput(goodApp), appId: Option.some("app_1") };

describe("reintersect check access changes", () => {
  it.effect("warns about every widening against the published manifest", () => {
    const seen: Array<PublishedManifestRequest> = [];
    const published: ReintersectAppManifest = {
      ...nextManifest,
      scopes: [],
      blocks: nextManifest.blocks.map((block) => ({
        ...block,
        actions: block.actions.map((action) => ({
          ...action,
          hints: { ...action.hints, readOnly: true },
        })),
      })),
    };

    return Effect.gen(function* () {
      const findings = yield* escalationFindings({
        ...withAppId,
        app: {
          ...withAppId.app,
          manifest: Option.some({ ...nextManifest, scopes: ["blocks:write"] }),
        },
      });

      expect(codes(findings)).toStrictEqual(["access-widened", "access-widened"]);
      expect(findings.map(({ message }) => message).join(" ")).toContain(
        "adds the scope blocks:write",
      );
      expect(findings.map(({ message }) => message).join(" ")).toContain(
        'lets the action "approve" of block "review" change data',
      );
      expect(seen[0]?.appId).toBe("app_1");
    }).pipe(
      Effect.provideService(PublishedManifests, publishedAs(Option.some(published), seen)),
      Effect.provide(cliLayer(signedInEnvironment())),
    );
  });

  it.effect("warns when a message action asks for more context, not when it asks for less", () => {
    const withContext = (context: "message" | "thread" | "conversation") => ({
      ...nextManifest,
      messageActions: [{ id: "summarize", label: "Summarize", context }],
    });
    const compare = (
      published: "message" | "thread" | "conversation",
      next: "message" | "thread" | "conversation",
    ) =>
      escalationFindings({
        ...withAppId,
        app: { ...withAppId.app, manifest: Option.some(withContext(next)) },
      }).pipe(
        Effect.provideService(
          PublishedManifests,
          publishedAs(Option.some(withContext(published)), []),
        ),
      );

    return Effect.gen(function* () {
      const widened = yield* compare("message", "conversation");
      const narrowed = yield* compare("conversation", "thread");

      expect(codes(widened)).toStrictEqual(["access-widened"]);
      expect(widened[0]?.message).toContain(
        'widens the context of the message action "summarize" to the conversation',
      );
      expect(narrowed).toStrictEqual([]);
    }).pipe(Effect.provide(cliLayer(signedInEnvironment())));
  });

  it.effect("finds nothing when the access is unchanged", () =>
    Effect.gen(function* () {
      expect(yield* escalationFindings(withAppId)).toStrictEqual([]);
    }).pipe(
      Effect.provideService(PublishedManifests, publishedAs(Option.some(nextManifest), [])),
      Effect.provide(cliLayer(signedInEnvironment())),
    ),
  );

  it.effect("skips with a note when signed out or the API can't answer", () =>
    Effect.gen(function* () {
      const signedOut = yield* escalationFindings(withAppId).pipe(
        Effect.provide(cliLayer(testEnvironment())),
      );
      const unsupported = yield* escalationFindings(withAppId).pipe(
        Effect.provide(cliLayer(signedInEnvironment())),
      );
      const noApp = yield* escalationFindings(checkInput(goodApp)).pipe(
        Effect.provide(cliLayer(signedInEnvironment())),
      );

      expect([signedOut, unsupported, noApp].map(codes)).toStrictEqual([
        ["access-not-compared"],
        ["access-not-compared"],
        ["access-not-compared"],
      ]);
      expect(unsupported[0]).toMatchObject({ severity: "info" });
    }),
  );
});

describe("reintersect check icons", () => {
  it("rejects block icons Reintersect doesn't render", () => {
    const app = createReintersectApp({ name: "Icons", slug: "icons" }).addBlock(Iconic);

    expect(codes(iconFindings(app["~spec"]))).toStrictEqual(["icon-unknown"]);
    expect(iconFindings(goodApp["~spec"])).toStrictEqual([]);
  });
});
