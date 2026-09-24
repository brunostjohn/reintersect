import { describe, expect, it } from "@effect/vitest";
import { Schema } from "effect";
import {
  LINEAR_REFERENCE_PROVIDER,
  LinearAccountWorkspaceMismatch,
  LinearReferenceTarget,
} from "#schema/externalReferences/linear";
import {
  EXTERNAL_REFERENCE_PROVIDERS,
  ExternalReferenceError,
  ExternalReferenceRateLimited,
  ExternalReferenceTarget,
  parseExternalReferenceIdentifier,
  parseExternalReferenceUrl,
} from "./externalReferences";

describe("external reference recognition", () => {
  it("round trips mismatch and safe rate-limit metadata through the wire contract", () => {
    const errors = [
      new LinearAccountWorkspaceMismatch({ message: "Connect an account in this workspace" }),
      new ExternalReferenceRateLimited({ message: "Try again shortly", retryAt: 1000 }),
    ];

    for (const error of errors) {
      const encoded = Schema.encodeSync(ExternalReferenceError)(error);

      expect(Schema.decodeUnknownSync(ExternalReferenceError)(encoded)).toEqual(error);
    }
    for (const retryAt of [-1, Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY]) {
      expect(
        Schema.is(ExternalReferenceRateLimited)({
          _tag: "ExternalReferenceRateLimited",
          message: "Try again shortly",
          retryAt,
        }),
      ).toBe(false);
    }
  });

  it("dispatches through the typed provider and decodes its canonical target", () => {
    const input = "https://linear.app/acme/issue/ENG-123/title?tracking=1";
    const parsed = LINEAR_REFERENCE_PROVIDER.parseUrl(input);
    expect(EXTERNAL_REFERENCE_PROVIDERS).toContain(LINEAR_REFERENCE_PROVIDER);
    expect(parseExternalReferenceUrl(input)).toEqual(parsed);
    expect(Schema.decodeUnknownSync(LinearReferenceTarget)(parsed)).toEqual(parsed);
    expect(Schema.decodeUnknownSync(ExternalReferenceTarget)(parsed)).toEqual(parsed);
  });

  it.each([
    ["https://github.com/acme/repo", "repository"],
    ["https://github.com/acme/repo/pull/123", "pull_request"],
    ["https://github.com/acme/repo/actions/workflows/ci.yml", "workflow"],
    ["https://github.com/acme/repo/actions/runs/456", "run"],
    ["https://github.com/acme/repo/actions/runs/456/job/789", "job"],
  ])("dispatches and decodes GitHub URL %s", (url, kind) => {
    const target = parseExternalReferenceUrl(url);

    expect(target).toMatchObject({ provider: "github", kind, url });
    expect(Schema.decodeUnknownSync(ExternalReferenceTarget)(target)).toEqual(target);
    expect(parseExternalReferenceIdentifier(url)).toBeUndefined();
  });

  it("does not invent a target for unsupported resources", () => {
    expect(parseExternalReferenceUrl("https://github.com/acme/repo/issues")).toBeUndefined();
    expect(
      parseExternalReferenceUrl("https://github.com/acme/repo/releases/tag/v1"),
    ).toBeUndefined();
    expect(parseExternalReferenceUrl("https://linear.app/acme/settings")).toBeUndefined();
    expect(Schema.is(ExternalReferenceTarget)({ provider: "github", identifier: "REI-123" })).toBe(
      false,
    );
  });
  it("reads a GitHub issue and a GitHub file into the shared target union", () => {
    const issue = parseExternalReferenceUrl("https://github.com/acme/repo/issues/123");
    const file = parseExternalReferenceUrl("https://github.com/acme/repo/blob/dev/src/index.ts");

    expect(issue).toMatchObject({ provider: "github", kind: "issue", identifier: "acme/repo#123" });
    expect(file).toMatchObject({
      provider: "github",
      kind: "file",
      identifier: "acme/repo:src/index.ts",
    });
    expect(Schema.is(ExternalReferenceTarget)(issue)).toBe(true);
    expect(Schema.is(ExternalReferenceTarget)(file)).toBe(true);
  });

  it("normalizes a standalone Linear identifier", () => {
    expect(parseExternalReferenceIdentifier("rei-123")).toEqual({
      provider: "linear",
      identifier: "REI-123",
    });
    expect(parseExternalReferenceIdentifier("Read REI-123")).toBeUndefined();
    expect(parseExternalReferenceIdentifier("REI-123 ")).toBeUndefined();
    expect(parseExternalReferenceIdentifier("REI-123\n")).toBeUndefined();
  });

  it("retains comment targets and removes tracking parameters", () => {
    expect(
      parseExternalReferenceUrl(
        "https://linear.app/acme/issue/ENG-123/title?utm=tracking#comment-123",
      ),
    ).toEqual({
      provider: "linear",
      identifier: "ENG-123",
      url: "https://linear.app/acme/issue/ENG-123/title#comment-123",
    });
  });

  it.each([
    "https://linear.app.evil/issue/ENG-123",
    "https://linear.app:443/acme/issue/ENG-123",
    "https://user@linear.app/acme/issue/ENG-123",
    "https://linear.app/acme/settings",
    "https://linear.app/acme/issue/ENG-123/extra/path",
    "https://linear.app/acme/issue/ENG-123\n",
    "https://linear.app\\acme/issue/ENG-123",
  ])("does not recognize unsafe or non-issue URL %s", (value) => {
    expect(parseExternalReferenceUrl(value)).toBeUndefined();
  });
});
