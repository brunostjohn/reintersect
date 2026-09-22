import assert from "node:assert/strict";
import test from "node:test";
import { Option } from "effect";
import {
  decodeManifestHash,
  isImageNotReady,
  persistenceMatches,
  persistenceScript,
  probeScript,
} from "./sandbox-smoke.mjs";

test("image readiness is classified from the SDK error code before its message", () => {
  assert.equal(
    isImageNotReady({
      json: { code: "image_not_ready" },
      message: "Bad Request",
      response: { status: 400 },
    }),
    true,
  );
  assert.equal(isImageNotReady({ json: { error: { code: "image_not_ready" } } }), true);
  assert.equal(isImageNotReady({ message: "the image is image_not_ready" }), true);
  assert.equal(
    isImageNotReady({ json: { code: "image_not_ready" }, response: { status: 500 } }),
    false,
  );
  assert.equal(isImageNotReady({ json: { code: "sandbox_limit" }, message: "too many" }), false);
  assert.equal(isImageNotReady(new Error("boom")), false);
  assert.equal(isImageNotReady(undefined), false);
});

test("the probed manifest hash is read only from well-formed manifest JSON", () => {
  assert.deepEqual(
    decodeManifestHash(JSON.stringify({ manifestHash: "bacacd34b09b", schemaVersion: 1 })),
    Option.some("bacacd34b09b"),
  );
  assert.deepEqual(decodeManifestHash(JSON.stringify({ schemaVersion: 1 })), Option.none());
  assert.deepEqual(decodeManifestHash("not json"), Option.none());
});

test("the persistence probe is written under the relocated workspace state directory", () => {
  const script = probeScript("probe-value");

  assert.match(script, /\/reintersect\/sandbox\/\.reintersect\/smoke-probe/u);
  assert.match(script, /"probe-value"/u);
  assert.doesNotMatch(script, /\/vercel/u);
  assert.doesNotMatch(persistenceScript, /\/vercel/u);
});

test("resumed sandboxes must report the relocated working directory and the persisted probe", () => {
  assert.equal(
    persistenceMatches({
      expectedProbe: "probe-value",
      output: "/reintersect/sandbox\nprobe-value",
    }),
    true,
  );
  assert.equal(
    persistenceMatches({ expectedProbe: "probe-value", output: "/vercel/sandbox\nprobe-value" }),
    false,
  );
  assert.equal(
    persistenceMatches({ expectedProbe: "probe-value", output: "/reintersect/sandbox\n" }),
    false,
  );
});
