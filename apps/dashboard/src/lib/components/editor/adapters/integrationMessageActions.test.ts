import type { InstalledIntegrationApp } from "./types";
import { Option } from "effect";
import { describe, expect, it } from "vitest";
import { integrationMessageActionsOf } from "./integrationMessageActions";

const INSTALLED: Omit<InstalledIntegrationApp, "manifest"> = {
  installId: "install-1",
  appId: "app-1",
  slug: "acme",
  name: "Acme",
  iconAssetId: null,
  dev: false,
  versionId: "version-1",
};

describe("integrationMessageActionsOf", () => {
  it("lists every installed app's message actions for the message menus", () => {
    const manifest = Option.some({
      blocks: [],
      references: [],
      messageActions: [
        { id: "file-ticket", label: "File a ticket", icon: "ticket" as const },
        { id: "summarize", label: "Summarize", context: "conversation" as const },
      ],
      commands: [],
      events: [],
    });

    expect(integrationMessageActionsOf([{ ...INSTALLED, manifest }])).toEqual([
      {
        key: "install-1:file-ticket",
        appId: "app-1",
        installId: "install-1",
        appName: "Acme",
        dev: false,
        iconUrl: undefined,
        actionId: "file-ticket",
        label: "File a ticket",
        icon: "ticket",
      },
      {
        key: "install-1:summarize",
        appId: "app-1",
        installId: "install-1",
        appName: "Acme",
        dev: false,
        iconUrl: undefined,
        actionId: "summarize",
        label: "Summarize",
        icon: undefined,
      },
    ]);
  });

  it("marks the actions of a developer's dev install", () => {
    const manifest = Option.some({
      blocks: [],
      references: [],
      messageActions: [{ id: "file-ticket", label: "File a ticket" }],
      commands: [],
      events: [],
    });

    expect(
      integrationMessageActionsOf([
        { ...INSTALLED, installId: "install-dev", dev: true, manifest },
        { ...INSTALLED, manifest },
      ]).map(({ key, dev }) => ({ key, dev })),
    ).toEqual([
      { key: "install-dev:file-ticket", dev: true },
      { key: "install-1:file-ticket", dev: false },
    ]);
  });

  it("offers nothing from an app whose manifest could not be read", () => {
    expect(integrationMessageActionsOf([{ ...INSTALLED, manifest: Option.none() }])).toEqual([]);
  });
});
