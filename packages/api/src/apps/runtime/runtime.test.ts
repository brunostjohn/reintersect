import { Either, Option, Schema } from "effect";
import { describe, expect, it } from "vitest";
import { ReintersectAppSlugSchema } from "#apps/primitives";
import {
  REINTERSECT_APP_RUNTIME_LOG_BATCH_MAX,
  ReintersectAppDispatchTargetHeaderSchema,
  ReintersectAppInboundLookupSchema,
  ReintersectAppRuntimeLogsRequestSchema,
  ReintersectAppRuntimeSlugSchema,
  ReintersectAppRuntimeTailEntrySchema,
  reintersectAppDispatchCanonicalString,
  reintersectAppScriptName,
  reintersectAppScriptOwner,
} from "./index";

const BUNDLE_SHA = "a".repeat(64);

const PUBLISHED = {
  v: 1,
  kind: "published",
  appId: "app1",
  installId: "install_1",
  versionId: "version_3",
  script: "app_app1_v3",
  egressHosts: ["api.linear.app", "*.example.com"],
} as const;

const PREVIEW = {
  v: 1,
  kind: "previewBundle",
  appId: "app1",
  installId: "install_dev",
  versionId: "version_4",
  previewId: "version_4",
  bundleSha: BUNDLE_SHA,
  compatibilityDate: "2026-09-01",
  envDigest: "env_digest_1",
  egressHosts: [],
} as const;

const TAIL_ENTRY = {
  deliveryId: "msg_1",
  appId: "app1",
  installId: "install_1",
  versionId: "version_3",
  scriptName: "app_app1_v3",
  outcome: "exception",
  eventTimestamp: 1_790_000_000_000,
  cpuTime: 3,
  wallTime: 12,
  truncated: false,
  logs: [],
  exceptions: [],
  droppedLogs: 0,
};

const backendHeader = (target: unknown) =>
  btoa(String.fromCharCode(...new TextEncoder().encode(JSON.stringify(target))))
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replace(/=+$/u, "");

const decodeHeader = (header: string) =>
  Schema.decodeEither(ReintersectAppDispatchTargetHeaderSchema)(header);

describe("dispatch target header", () => {
  it("round-trips published and preview targets through the shared header codec", () => {
    for (const target of [PUBLISHED, PREVIEW]) {
      const header = Schema.encodeSync(ReintersectAppDispatchTargetHeaderSchema)(target);

      expect(decodeHeader(header)).toEqual(Either.right(target));
      expect(decodeHeader(backendHeader(target))).toEqual(Either.right(target));
    }
  });

  it("carries socket destinations and the bundle of a published version that opens sockets", () => {
    const target = {
      ...PUBLISHED,
      egressHosts: ["api.linear.app", "postgres://db.example.com:5432"],
      bundle: { bundleSha: BUNDLE_SHA, compatibilityDate: "2026-09-01", envDigest: "env_digest_2" },
    };

    expect(decodeHeader(backendHeader(target))).toEqual(Either.right(target));
    expect(
      Either.isLeft(
        decodeHeader(backendHeader({ ...PUBLISHED, egressHosts: ["db.example.com:5432"] })),
      ),
    ).toBe(true);
  });

  it("ignores additive fields from a newer backend", () => {
    expect(decodeHeader(backendHeader({ ...PUBLISHED, region: "weur" }))).toEqual(
      Either.right(PUBLISHED),
    );
  });

  it("refuses other versions, retired kinds, foreign scripts and split preview ids", () => {
    for (const target of [
      { ...PUBLISHED, v: 2 },
      { ...PUBLISHED, script: "app_app2_v3" },
      { ...PREVIEW, previewId: "version_5" },
      {
        v: 1,
        kind: "previewScript",
        appId: "app1",
        installId: "install_dev",
        versionId: "version_4",
        previewId: "version_4",
        script: "preview_p1",
        egressHosts: [],
      },
    ]) {
      expect(Either.isLeft(decodeHeader(backendHeader(target)))).toBe(true);
    }
  });
});

describe("dispatch signing", () => {
  it("builds the canonical string of the shared golden vector", () => {
    expect(
      reintersectAppDispatchCanonicalString({
        method: "post",
        path: "/i/install_1/reintersect?attempt=1",
        webhookId: "msg_2mJ8Zr4Q",
        timestamp: "1790000000",
        target: "app_app1_v3",
      }),
    ).toBe("POST\n/i/install_1/reintersect?attempt=1\nmsg_2mJ8Zr4Q\n1790000000\napp_app1_v3");
  });
});

describe("runtime identities", () => {
  it("parses the owner of published scripts and preview loader ids", () => {
    const ownerOf = (name: string) => Option.getOrNull(reintersectAppScriptOwner(name));

    expect(reintersectAppScriptName({ appId: "app1", number: 3 })).toBe("app_app1_v3");
    expect(ownerOf("app_app1_v3")).toBe("app1");
    expect(ownerOf("app_x_v1_v12")).toBe("x_v1");
    expect(ownerOf(`app1:${BUNDLE_SHA}:${"b".repeat(64)}`)).toBe("app1");

    for (const name of ["app_app1", "app1:abc:def", "worker", "app_app1_vx"]) {
      expect(ownerOf(name)).toBeNull();
    }
  });

  it("accepts exactly the slugs the app registry accepts", () => {
    for (const slug of ["ab", "abc", "linear-sync", "Linear", "a".repeat(32), "a".repeat(33)]) {
      expect(Schema.is(ReintersectAppRuntimeSlugSchema)(slug)).toBe(
        Schema.is(ReintersectAppSlugSchema)(slug),
      );
    }
  });

  it("looks up inbound targets by slug or app id, never both", () => {
    const decode = Schema.decodeUnknownEither(ReintersectAppInboundLookupSchema, {
      onExcessProperty: "error",
    });

    expect(Either.isRight(decode({ slug: "linear-sync" }))).toBe(true);
    expect(Either.isRight(decode({ appId: "app1" }))).toBe(true);
    expect(Either.isLeft(decode({ slug: "linear-sync", appId: "app1" }))).toBe(true);
  });
});

describe("tail entries", () => {
  const decodeLogs = Schema.decodeUnknownEither(ReintersectAppRuntimeLogsRequestSchema, {
    onExcessProperty: "error",
  });

  it("accepts entries whose script belongs to the attributed app", () => {
    expect(Schema.is(ReintersectAppRuntimeTailEntrySchema)(TAIL_ENTRY)).toBe(true);
    expect(
      Schema.is(ReintersectAppRuntimeTailEntrySchema)({
        ...TAIL_ENTRY,
        scriptName: `app1:${BUNDLE_SHA}:${"c".repeat(64)}`,
      }),
    ).toBe(true);
    expect(Schema.is(ReintersectAppRuntimeTailEntrySchema)({ ...TAIL_ENTRY, appId: "app2" })).toBe(
      false,
    );
  });

  it("caps batches, exception names and messages", () => {
    const entries = (count: number) => Array.from({ length: count }, () => TAIL_ENTRY);
    const exception = (name: string) => ({
      ...TAIL_ENTRY,
      exceptions: [{ name, message: "boom", timestamp: 1 }],
    });

    expect(
      Either.isRight(decodeLogs({ entries: entries(REINTERSECT_APP_RUNTIME_LOG_BATCH_MAX) })),
    ).toBe(true);
    expect(
      Either.isLeft(decodeLogs({ entries: entries(REINTERSECT_APP_RUNTIME_LOG_BATCH_MAX + 1) })),
    ).toBe(true);
    expect(Either.isRight(decodeLogs({ entries: [exception("E".repeat(1000))] }))).toBe(true);
    expect(Either.isLeft(decodeLogs({ entries: [exception("E".repeat(1001))] }))).toBe(true);
  });
});
