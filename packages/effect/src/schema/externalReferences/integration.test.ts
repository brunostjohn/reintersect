import { Option, Schema } from "effect";
import { describe, expect, it } from "vitest";
import { ExternalReferenceDetails, ExternalReferenceTarget } from "./index";
import {
  IntegrationReferenceTarget,
  integrationRef,
  integrationReferenceIdentifier,
  integrationReferenceTargetOf,
  parseIntegrationRef,
  parseIntegrationReferenceIdentifier,
} from "./integration";

const APP_ID = "cm8x2k1v40000abcd1234efgh";

const IDENTITY = { appId: APP_ID, kind: "deployment", externalId: "dpl_9fJ2kQ" };

const IDENTIFIER = `${APP_ID}:deployment:dpl_9fJ2kQ`;

const ADDRESS = "https://vercel.com/acme/web/dpl_9fJ2kQ";

const TARGET = {
  provider: "integration" as const,
  ...IDENTITY,
  identifier: IDENTIFIER,
  url: ADDRESS,
};

describe("integration reference identifiers", () => {
  it("writes and reads the app id, the kind and the external id", () => {
    expect(integrationReferenceIdentifier(IDENTITY)).toBe(IDENTIFIER);
    expect(parseIntegrationReferenceIdentifier(IDENTIFIER)).toStrictEqual(Option.some(IDENTITY));
  });

  it("keeps every separator after the kind inside the external id", () => {
    expect(parseIntegrationReferenceIdentifier("app_1:pull-request:acme/web:42")).toStrictEqual(
      Option.some({ appId: "app_1", kind: "pull-request", externalId: "acme/web:42" }),
    );
  });

  it.each([
    ["no kind", `${APP_ID}:dpl_9fJ2kQ`],
    ["an empty external id", `${APP_ID}:deployment:`],
    ["an uppercase kind", `${APP_ID}:Deployment:dpl_9fJ2kQ`],
    ["a kind past 48 characters", `app_1:${"k".repeat(49)}:dpl_9fJ2kQ`],
    ["an app id past 128 characters", `${"a".repeat(129)}:deployment:dpl_9fJ2kQ`],
    ["an external id past 200 characters", `app_1:deployment:${"x".repeat(201)}`],
  ])("rejects an identifier with %s", (_, identifier) => {
    expect(parseIntegrationReferenceIdentifier(identifier)).toStrictEqual(Option.none());
  });

  it("stores the identifier under the integration prefix", () => {
    expect(integrationRef(IDENTIFIER)).toBe(`integration:${IDENTIFIER}`);
    expect(parseIntegrationRef(`integration:${IDENTIFIER}`)).toStrictEqual(Option.some(IDENTITY));
    expect(parseIntegrationRef(`web:${ADDRESS}`)).toStrictEqual(Option.none());
  });
});

describe("integration reference targets", () => {
  const isTarget = Schema.is(IntegrationReferenceTarget);

  it("reads a target from an identifier and an https address", () => {
    expect(integrationReferenceTargetOf({ identifier: IDENTIFIER, url: ADDRESS })).toStrictEqual(
      TARGET,
    );
    expect(isTarget(TARGET)).toBe(true);
    expect(Schema.is(ExternalReferenceTarget)(TARGET)).toBe(true);
  });

  it("refuses plain http, userinfo and identifiers that disagree with their parts", () => {
    expect(
      integrationReferenceTargetOf({ identifier: IDENTIFIER, url: "http://vercel.com/acme" }),
    ).toBeUndefined();
    expect(
      integrationReferenceTargetOf({ identifier: IDENTIFIER, url: "https://a:b@vercel.com/acme" }),
    ).toBeUndefined();
    expect(isTarget({ ...TARGET, url: "http://vercel.com/acme" })).toBe(false);
    expect(isTarget({ ...TARGET, externalId: "dpl_other" })).toBe(false);
  });
});

describe("integration reference details", () => {
  const decode = Schema.decodeUnknownOption(ExternalReferenceDetails);

  const withheld = {
    ...TARGET,
    title: "vercel.com",
    description: null,
    access: "notFound",
  };

  it("decodes a granted reference with its core fields and an optional block", () => {
    const granted = {
      ...TARGET,
      title: "Production deploy",
      description: "Deployed main to production.",
      access: "granted",
      summary: "Deployed main to production.",
      status: { state: "success", label: "Ready" },
      block: { type: "uiBlock", attrs: { catalog: 1 }, content: [] },
    };

    expect(decode(granted)).toStrictEqual(Option.some(granted));
  });

  it("carries the app's revision and visibility and refuses malformed ones", () => {
    const granted = {
      ...TARGET,
      title: "Production deploy",
      description: "Deployed main to production.",
      access: "granted",
      summary: "Deployed main to production.",
      revision: 7,
      visibility: "public",
    };

    expect(decode(granted)).toStrictEqual(Option.some(granted));
    expect(decode({ ...granted, revision: -1 })).toStrictEqual(Option.none());
    expect(decode({ ...granted, revision: 1.5 })).toStrictEqual(Option.none());
    expect(decode({ ...granted, visibility: "secret" })).toStrictEqual(Option.none());
  });

  it("decodes a withheld reference from its address alone", () => {
    expect(decode(withheld)).toStrictEqual(Option.some(withheld));
    expect(decode({ ...withheld, access: "forbidden" })).toMatchObject({ _tag: "Some" });
  });

  it("refuses a granted reference without a summary and an unknown status state", () => {
    expect(decode({ ...withheld, access: "granted" })).toStrictEqual(Option.none());
    expect(
      decode({
        ...withheld,
        access: "granted",
        summary: "Deployed",
        status: { state: "exploded", label: "Boom" },
      }),
    ).toStrictEqual(Option.none());
  });
});
