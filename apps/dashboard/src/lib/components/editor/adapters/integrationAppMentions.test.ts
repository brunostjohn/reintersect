import type { IntegrationManifest } from "./integrationManifest";
import type { InstalledIntegrationApp } from "./types";
import { Option } from "effect";
import { describe, expect, it } from "vitest";
import { appMentionItemsOf } from "./integrationAppMentions";

const installed = (
  overrides: Partial<InstalledIntegrationApp> & { readonly events?: IntegrationManifest["events"] },
): InstalledIntegrationApp => ({
  installId: "install_1",
  appId: "app_1",
  slug: "acme",
  name: "Acme",
  iconAssetId: null,
  dev: false,
  versionId: "version_1",
  manifest: Option.some({
    blocks: [],
    references: [],
    messageActions: [],
    commands: [],
    events: overrides.events ?? [],
  }),
  ...overrides,
});

describe("appMentionItemsOf", () => {
  it("offers workspace installs that listen for mentions", () => {
    expect(
      appMentionItemsOf([
        installed({ events: ["app.mentioned"], iconUrl: "https://cdn.test/acme.png" }),
        installed({ installId: "install_2", events: ["post.created"] }),
        installed({ installId: "install_dev", dev: true, events: ["app.mentioned"] }),
      ]),
    ).toEqual([
      {
        id: "install_1",
        type: "app",
        text: "Acme",
        imageUrl: "https://cdn.test/acme.png",
        subtitle: "App",
        keywords: ["acme"],
      },
    ]);
  });
});
