import { Duration, Schema } from "effect";
import { describe, expect, it } from "vitest";
import {
  REINTERSECT_APP_DELIVERY_CLASS_HEADER,
  REINTERSECT_APP_INTERACTIVE_DEADLINE,
  REINTERSECT_APP_WEBHOOK_ID_HEADER,
  REINTERSECT_APP_WEBHOOK_SIGNATURE_HEADER,
  REINTERSECT_APP_WEBHOOK_TIMESTAMP_HEADER,
  ReintersectAppDeliveryEnvelopeSchema,
} from "./delivery";
import { ReintersectAppInteractiveDeliverySchema } from "./interactive";
import {
  ReintersectAppBlockActionResultSchema,
  ReintersectAppBlockRenderResultSchema,
  ReintersectAppInvocationDeferralSchema,
  ReintersectAppReferenceResolveResultSchema,
} from "./interactiveResults";
import { ReintersectAppLifecycleDeliverySchema } from "./lifecycle";

const envelope = {
  id: "msg_1",
  timestamp: "2026-10-04T12:00:00.000Z",
  app: { id: "app-id", slug: "deploys", version: 3 },
  install: { id: "install-id", workspaceId: "workspace-id", kind: "workspace" },
  installToken: { token: "reiapp_short", expiresAt: "2026-10-04T13:00:00.000Z" },
  actor: { memberId: "member-id", name: "Ada" },
  locale: "en-IE",
  timeZone: "Europe/Dublin",
};

const block = {
  id: "block-id",
  type: "go-no-go",
  props: { service: "web" },
  state: { votes: 2 },
  revision: 4,
};

const tree = {
  type: "uiBlock",
  attrs: { catalog: 1, summary: "Go / no-go for web" },
  content: [{ type: "uiHeader", content: [] }],
};

describe("delivery envelope", () => {
  it("uses Standard Webhooks header names and a five second interactive deadline", () => {
    expect([
      REINTERSECT_APP_WEBHOOK_ID_HEADER,
      REINTERSECT_APP_WEBHOOK_TIMESTAMP_HEADER,
      REINTERSECT_APP_WEBHOOK_SIGNATURE_HEADER,
      REINTERSECT_APP_DELIVERY_CLASS_HEADER,
    ]).toEqual(["webhook-id", "webhook-timestamp", "webhook-signature", "reintersect-delivery"]);
    expect(Duration.toMillis(REINTERSECT_APP_INTERACTIVE_DEADLINE)).toBe(5000);
  });

  it("decodes interactive deliveries and drops additive fields", () => {
    const decoded = Schema.decodeUnknownSync(ReintersectAppInteractiveDeliverySchema)({
      ...envelope,
      futureEnvelopeField: true,
      type: "block.render",
      data: { block: { ...block, futureBlockField: 1 }, mode: "interactive" },
    });

    expect(decoded).toEqual({
      ...envelope,
      timestamp: new Date(envelope.timestamp),
      installToken: { token: "reiapp_short", expiresAt: new Date("2026-10-04T13:00:00.000Z") },
      type: "block.render",
      data: { block, mode: "interactive" },
    });
  });

  it("keeps growing vocabularies open on the delivery side", () => {
    const decoded = Schema.decodeUnknownSync(ReintersectAppInteractiveDeliverySchema)({
      ...envelope,
      install: { ...envelope.install, kind: "sandbox" },
      type: "block.render",
      data: { block, mode: "preview" },
    });
    const installed = Schema.decodeUnknownSync(ReintersectAppLifecycleDeliverySchema)({
      ...envelope,
      type: "app.installed",
      data: { scopes: ["blocks:write", "files:write"], config: {}, version: 3 },
    });

    expect(decoded.install.kind).toBe("sandbox");
    expect(installed.type === "app.installed" && installed.data.scopes).toEqual([
      "blocks:write",
      "files:write",
    ]);
  });

  it("carries the install config as a JSON object and tolerates its absence", () => {
    const decode = Schema.decodeUnknownSync(ReintersectAppLifecycleDeliverySchema);
    const delivery = (install: unknown) => ({
      ...envelope,
      install,
      type: "app.uninstalled",
      data: { reason: "uninstalled" },
    });
    const config = { team: "platform", channels: ["deploys"], limits: { daily: 3 } };

    expect(decode(delivery({ ...envelope.install, config })).install).toEqual({
      ...envelope.install,
      config,
    });
    expect(decode(delivery(envelope.install)).install).toEqual(envelope.install);
    expect(() => decode(delivery({ ...envelope.install, config: ["team"] }))).toThrow();
    expect(() => decode(delivery({ ...envelope.install, config: "team=platform" }))).toThrow();
  });

  it("requires the short-lived install token on every delivery", () => {
    const { installToken: _installToken, ...withoutToken } = envelope;

    expect(() =>
      Schema.decodeUnknownSync(ReintersectAppLifecycleDeliverySchema)({
        ...withoutToken,
        type: "app.uninstalled",
        data: { reason: "uninstalled" },
      }),
    ).toThrow();
  });

  it("lets routers peek at unknown delivery types through the generic envelope", () => {
    const delivery = { ...envelope, type: "block.archived", data: { blockId: "block-id" } };

    expect(() =>
      Schema.decodeUnknownSync(ReintersectAppLifecycleDeliverySchema)(delivery),
    ).toThrow();
    expect(Schema.decodeUnknownSync(ReintersectAppDeliveryEnvelopeSchema)(delivery).type).toBe(
      "block.archived",
    );
  });
});

describe("interactive results", () => {
  it("accepts a rendered tree with its action table and rejects excess properties", () => {
    const result = { tree, actions: { a0: { name: "promote", args: { to: "production" } } } };

    expect(Schema.decodeUnknownSync(ReintersectAppBlockRenderResultSchema)(result)).toEqual(result);
    expect(() =>
      Schema.decodeUnknownSync(ReintersectAppBlockRenderResultSchema)({ ...result, html: "<b/>" }),
    ).toThrow();
    expect(() =>
      Schema.decodeUnknownSync(ReintersectAppBlockRenderResultSchema)({
        ...result,
        actions: { promote: { name: "promote" } },
      }),
    ).toThrow();
  });

  it("requires tree and actions together and bounds notices and URLs", () => {
    const decode = Schema.decodeUnknownSync(ReintersectAppBlockActionResultSchema);

    expect(decode({ state: { votes: 3 }, notice: { tone: "success", text: "Promoted" } })).toEqual({
      state: { votes: 3 },
      notice: { tone: "success", text: "Promoted" },
    });
    expect(() => decode({ tree })).toThrow();
    expect(() => decode({ notice: { tone: "success", text: "x".repeat(141) } })).toThrow();
    expect(() => decode({ notice: { tone: "loud", text: "Promoted" } })).toThrow();
    expect(() => decode({ openUrl: "http://example.com" })).toThrow();
    expect(() => decode({ final: { summary: "Done" }, color: "red" })).toThrow();
  });

  it("takes a deferral's visibility as a closed literal and an optional streaming flag", () => {
    const decode = Schema.decodeUnknownSync(ReintersectAppInvocationDeferralSchema);

    expect(decode({ visibility: "public" })).toEqual({ visibility: "public" });
    expect(decode({ visibility: "private" })).toEqual({ visibility: "private" });
    expect(decode({ visibility: "private", streaming: true })).toEqual({
      visibility: "private",
      streaming: true,
    });
    expect(() => decode({ visibility: "private", streaming: "yes" })).toThrow();
    expect(() => decode({})).toThrow();
    expect(() => decode({ visibility: "secret" })).toThrow();
    expect(() => decode({ visibility: "public", content: "Working on it" })).toThrow();
  });

  it("decodes granted, withheld and unavailable reference resolutions", () => {
    const decode = Schema.decodeUnknownSync(ReintersectAppReferenceResolveResultSchema);
    const granted = {
      url: "https://vercel.com/acme/web/dpl_1",
      access: "granted",
      visibility: "restricted",
      externalId: "dpl_1",
      title: "web: dpl_1",
      status: { state: "running", label: "Building" },
      summary: "Deployment dpl_1 of web is building.",
    };

    expect(
      decode({
        items: [
          granted,
          { url: "https://vercel.com/x/y/z", access: "notFound" },
          { url: "https://vercel.com/x/y/q", access: "unavailable" },
        ],
      }).items,
    ).toHaveLength(3);
    expect(() => decode({ items: [{ url: granted.url, access: "broken" }] })).toThrow();
    expect(() =>
      decode({ items: [{ ...granted, status: { state: "exploded", label: "?" } }] }),
    ).toThrow();
    expect(() => decode({ items: [{ url: granted.url, access: "granted" }] })).toThrow();
  });
});
