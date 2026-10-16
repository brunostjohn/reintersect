import { Option, Schema } from "effect";
import { describe, expect, it } from "vitest";
import {
  ConnectorResourceProviderSchema,
  connectorResourceProviderFromSlug,
  IntegrationProviderSchema,
  integrationProviderFromSlug,
  integrationProviderLabel,
  integrationToolkitSlug,
  isIntegrationProvider,
  isWriteBackProvider,
  memberIntegrationProviderFromSlug,
  WorkspaceGranolaIntegrationStateSchema,
  WorkspaceIntegrationMetadataSchema,
  workspaceIntegrationCooldown,
  workspaceIntegrationRateLimitedUntil,
} from "./integrations";

const PROVIDERS = IntegrationProviderSchema.literals;

describe("integration provider slugs", () => {
  it("round trips every provider through its toolkit slug", () => {
    expect(
      PROVIDERS.map((provider) =>
        Option.getOrNull(integrationProviderFromSlug(integrationToolkitSlug(provider))),
      ),
    ).toStrictEqual([...PROVIDERS]);
  });

  it("reads the Granola slug in any casing and labels it for people", () => {
    expect(Option.getOrNull(integrationProviderFromSlug("GRANOLA"))).toBe("Granola");
    expect(integrationToolkitSlug("Granola")).toBe("granola");
    expect(integrationProviderLabel("Granola")).toBe("Granola");
  });

  it("never answers Granola for a member connection", () => {
    expect(Option.isNone(memberIntegrationProviderFromSlug("granola"))).toBe(true);
    expect(Option.getOrNull(memberIntegrationProviderFromSlug("github"))).toBe("Github");
  });
});

describe("workspace integration metadata", () => {
  it("decodes the Granola state the connect flow stores", () => {
    expect(
      Schema.decodeUnknownSync(WorkspaceIntegrationMetadataSchema)({
        granola: {
          webhookRegistered: false,
          webhookReason: "plan",
          lastDeliveryAt: null,
        },
      }),
    ).toStrictEqual({
      granola: { webhookRegistered: false, webhookReason: "plan", lastDeliveryAt: null },
    });
  });

  it("refuses a webhook reason the connect flow cannot produce", () => {
    expect(
      Option.isNone(
        Schema.decodeUnknownOption(WorkspaceGranolaIntegrationStateSchema)({
          webhookRegistered: true,
          webhookReason: "rate_limit",
          lastDeliveryAt: null,
        }),
      ),
    ).toBe(true);
  });
});

describe("workspace integration provider cooldowns", () => {
  const NOW = new Date("2026-09-22T12:00:00.000Z");

  it("reads the cooldown a throttled provider left on its own state", () => {
    const metadata = {
      linear: {
        emojiId: null,
        emojiProvisionedAt: null,
        rateLimitedUntil: "2026-09-22T12:05:00.000Z",
      },
    };

    expect(
      Option.getOrNull(workspaceIntegrationRateLimitedUntil({ metadata, provider: "Linear" })),
    ).toBe("2026-09-22T12:05:00.000Z");
    expect(
      Option.getOrNull(workspaceIntegrationCooldown({ metadata, now: NOW, provider: "Linear" })),
    ).toStrictEqual(new Date("2026-09-22T12:05:00.000Z"));
    expect(
      Option.isNone(workspaceIntegrationCooldown({ metadata, now: NOW, provider: "Github" })),
    ).toBe(true);
  });

  it("stops treating a cooldown that has run out as one", () => {
    expect(
      Option.isNone(
        workspaceIntegrationCooldown({
          metadata: {
            github: {
              repositorySelection: null,
              targetType: null,
              rateLimitedUntil: "2026-09-22T11:59:59.000Z",
            },
          },
          now: NOW,
          provider: "Github",
        }),
      ),
    ).toBe(true);
  });

  it("ignores a stored cooldown that is not a date", () => {
    expect(
      Option.isNone(
        workspaceIntegrationCooldown({
          metadata: {
            granola: {
              webhookRegistered: true,
              webhookReason: null,
              lastDeliveryAt: null,
              rateLimitedUntil: "whenever",
            },
          },
          now: NOW,
          provider: "Granola",
        }),
      ),
    ).toBe(true);
  });

  it("decodes metadata a workspace stored before the cooldown existed", () => {
    expect(
      Schema.decodeUnknownSync(WorkspaceIntegrationMetadataSchema)({
        linear: { emojiId: "emoji_1", emojiProvisionedAt: null },
      }),
    ).toStrictEqual({ linear: { emojiId: "emoji_1", emojiProvisionedAt: null } });
    expect(
      Option.isNone(
        workspaceIntegrationRateLimitedUntil({
          metadata: { linear: { emojiId: "emoji_1", emojiProvisionedAt: null } },
          provider: "Linear",
        }),
      ),
    ).toBe(true);
  });
});

describe("connector resource providers", () => {
  it("keeps web, Reintersect and app references out of the integration providers", () => {
    expect(ConnectorResourceProviderSchema.literals).toStrictEqual([
      "Github",
      "Linear",
      "Granola",
      "Web",
      "Reintersect",
      "Integration",
    ]);
    expect(isIntegrationProvider("Github")).toBe(true);
    expect(isIntegrationProvider("Web")).toBe(false);
    expect(isIntegrationProvider("Reintersect")).toBe(false);
    expect(isIntegrationProvider("Integration")).toBe(false);
  });

  it.each([
    ["Github", true],
    ["Linear", true],
    ["Granola", false],
    ["Web", false],
    ["Reintersect", false],
    ["Integration", false],
  ] as const)("writes back to %s: %s", (provider, expected) => {
    expect(isWriteBackProvider(provider)).toBe(expected);
  });

  it("reads every provider slug", () => {
    expect(connectorResourceProviderFromSlug("web")).toStrictEqual(Option.some("Web"));
    expect(connectorResourceProviderFromSlug("reintersect")).toStrictEqual(
      Option.some("Reintersect"),
    );
    expect(connectorResourceProviderFromSlug("granola")).toStrictEqual(Option.some("Granola"));
    expect(connectorResourceProviderFromSlug("integration")).toStrictEqual(
      Option.some("Integration"),
    );
    expect(connectorResourceProviderFromSlug("notion")).toStrictEqual(Option.none());
  });
});
