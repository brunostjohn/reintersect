import type { ConnectorResourceRecord } from "#schema/connectorResourceProjection";
import type { ExternalReferenceDetails } from "./index";
import { Option } from "effect";
import { describe, expect, it } from "vitest";
import {
  connectorResourceStateOf,
  referenceDetailsOfRecord,
  snapshotOfReferenceDetails,
} from "#schema/connectorResourceProjection";
import {
  CONNECTOR_RESOURCE_DETAILS_VERSION,
  connectorResourceLabel,
  connectorResourceRefDetails,
} from "#schema/connectorResources";
import { stateLineOf } from "#schema/referenceLines/index";

const SYNCED_AT = new Date("2026-10-04T10:00:00.000Z");

const APP_ID = "cm8x2k1v40000abcd1234efgh";

const IDENTIFIER = `${APP_ID}:deployment:dpl_9fJ2kQ`;

const EXTERNAL_REF = `integration:${IDENTIFIER}`;

const ADDRESS = "https://vercel.com/acme/web/dpl_9fJ2kQ";

const IDENTITY = {
  provider: "integration",
  appId: APP_ID,
  kind: "deployment",
  externalId: "dpl_9fJ2kQ",
  identifier: IDENTIFIER,
  url: ADDRESS,
} as const;

const GRANTED = {
  ...IDENTITY,
  title: "Production deploy",
  description: "Deployed main to production.",
  access: "granted",
  summary: "Deployed main to production.",
  subtitle: "acme/web on main",
  icon: "rocket",
  status: { state: "success", label: "Ready" },
  updatedAt: "2026-10-04T09:00:00.000Z",
  block: { type: "uiBlock", attrs: { catalog: 1, summary: "Deployed" }, content: [] },
  blockText: "Deployed main to production.",
  revision: 1_728_036_102_000,
  visibility: "restricted",
} satisfies ExternalReferenceDetails;

const WITHHELD = {
  ...IDENTITY,
  title: "vercel.com",
  description: null,
  access: "notFound",
} satisfies ExternalReferenceDetails;

const recordOf = (details: ExternalReferenceDetails): ConnectorResourceRecord => {
  const snapshot = snapshotOfReferenceDetails(details);

  return {
    ...snapshot,
    provider: "Integration",
    externalRef: EXTERNAL_REF,
    details: JSON.parse(JSON.stringify(snapshot.details)) as unknown,
    syncedAt: SYNCED_AT,
  };
};

describe("integration reference snapshots", () => {
  it("writes the summary, the status label and the presentation fields", () => {
    expect(snapshotOfReferenceDetails(GRANTED)).toStrictEqual({
      url: ADDRESS,
      title: "Production deploy",
      description: "Deployed main to production.",
      state: "Ready",
      authorLogin: null,
      authorName: null,
      authorAvatarUrl: null,
      externalCreatedAt: null,
      externalUpdatedAt: new Date("2026-10-04T09:00:00.000Z"),
      details: {
        _tag: "integration",
        version: CONNECTOR_RESOURCE_DETAILS_VERSION,
        access: "granted",
        subtitle: "acme/web on main",
        icon: "rocket",
        status: { state: "success", label: "Ready" },
        updatedAt: "2026-10-04T09:00:00.000Z",
        block: GRANTED.block,
        blockText: "Deployed main to production.",
        revision: 1_728_036_102_000,
        visibility: "restricted",
      },
    });
  });

  it("keeps only the access of a withheld reference and titles it by its host", () => {
    expect(snapshotOfReferenceDetails({ ...WITHHELD, title: "" })).toMatchObject({
      title: "vercel.com",
      description: "",
      state: null,
      details: {
        _tag: "integration",
        version: CONNECTOR_RESOURCE_DETAILS_VERSION,
        access: "notFound",
      },
    });
  });
});

describe("integration reference records", () => {
  it.each([
    ["a granted reference", GRANTED],
    ["a withheld reference", WITHHELD],
  ] as const)("round trips %s through the record", (_, details) => {
    expect(referenceDetailsOfRecord(recordOf(details))).toStrictEqual(Option.some(details));
  });

  it("answers none for a placeholder that was never resolved", () => {
    const record = {
      ...recordOf(WITHHELD),
      details: connectorResourceRefDetails({
        provider: "Integration",
        externalRef: EXTERNAL_REF,
        url: ADDRESS,
      }),
    };

    expect(record.details).toStrictEqual({ _tag: "integration" });
    expect(referenceDetailsOfRecord(record)).toStrictEqual(Option.none());
  });

  it("answers none when the stored ref does not name an app reference", () => {
    expect(
      referenceDetailsOfRecord({ ...recordOf(GRANTED), externalRef: `web:${ADDRESS}` }),
    ).toStrictEqual(Option.none());
  });

  it("labels a record by its kind and external id", () => {
    expect(connectorResourceLabel(EXTERNAL_REF)).toBe("deployment dpl_9fJ2kQ");
  });

  it("draws no state line", () => {
    expect(stateLineOf(GRANTED, SYNCED_AT)).toBeNull();
    expect(stateLineOf(WITHHELD, SYNCED_AT)).toBeNull();
  });
});

describe("integration reference states", () => {
  const stateOf = (details: ExternalReferenceDetails) =>
    connectorResourceStateOf(snapshotOfReferenceDetails(details));

  it.each([
    ["success", { tone: "success", terminal: true }],
    ["running", { tone: "info", terminal: false }],
    ["failure", { tone: "danger", terminal: true }],
    ["blocked", { tone: "warning", terminal: false }],
    ["cancelled", { tone: "muted", terminal: true }],
  ] as const)("reads a %s status as its tone", (state, expected) => {
    expect(stateOf({ ...GRANTED, status: { state, label: "Deploy" } })).toStrictEqual({
      ...expected,
      label: "Deploy",
    });
  });

  it("reads a granted reference without a status as available", () => {
    expect(stateOf({ ...WITHHELD, access: "granted", summary: "Deployed" })).toStrictEqual({
      tone: "neutral",
      label: "Available",
      terminal: false,
    });
  });

  it("reads withheld and unresolved references as quiet", () => {
    expect(stateOf(WITHHELD)).toStrictEqual({
      tone: "muted",
      label: "Unavailable",
      terminal: false,
    });
    expect(
      connectorResourceStateOf({ details: { _tag: "integration" }, state: null }),
    ).toStrictEqual({ tone: "neutral", label: "Pending", terminal: false });
  });
});
