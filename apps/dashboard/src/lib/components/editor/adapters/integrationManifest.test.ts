import { Option } from "effect";
import { describe, expect, it } from "vitest";
import { integrationManifestOf } from "./integrationManifest";

const STORED_MANIFEST = {
  schemaVersion: 1,
  name: "Deploys",
  slug: "deploys",
  hosting: "self",
  endpoint: { url: "https://deploys.example.com/reintersect" },
  scopes: ["blocks:write"],
  egressHosts: [],
  domains: [],
  env: [],
  blocks: [
    {
      type: "deploy",
      title: "Deploy",
      insertable: true,
      reopenable: false,
      props: { type: "object", properties: { service: { type: "string" } } },
      state: {},
      inputs: {},
      sections: [],
      actions: [],
    },
  ],
  references: [
    {
      kind: "deployment",
      title: "Deployment",
      patterns: [{ id: "deployment", pattern: "https://deploys.example.com/:team/:id" }],
      searchable: true,
      hasBlock: false,
    },
  ],
  messageActions: [{ id: "file-ticket", label: "File a ticket", icon: "ticket" }],
  events: ["app.mentioned"],
};

describe("integrationManifestOf", () => {
  it("projects the parts the editor needs from the canonical manifest", () => {
    const manifest = Option.getOrThrow(integrationManifestOf(STORED_MANIFEST));

    expect(manifest.blocks.map(({ type, insertable }) => ({ type, insertable }))).toEqual([
      { type: "deploy", insertable: true },
    ]);
    expect(manifest.references.map(({ kind }) => kind)).toEqual(["deployment"]);
    expect(manifest.messageActions).toEqual([
      { id: "file-ticket", label: "File a ticket", icon: "ticket" },
    ]);
    expect(manifest.events).toEqual(["app.mentioned"]);
  });

  it("refuses a manifest the canonical schema rejects instead of reading it as empty", () => {
    expect(integrationManifestOf({ blocks: [], references: [] })).toStrictEqual(Option.none());
    expect(integrationManifestOf({ ...STORED_MANIFEST, schemaVersion: 2 })).toStrictEqual(
      Option.none(),
    );
    expect(integrationManifestOf(null)).toStrictEqual(Option.none());
  });

  it("carries commands and message action context, with no commands when none are declared", () => {
    const deploy = {
      name: "deploy",
      description: "Deploy a service",
      options: [
        {
          name: "env",
          description: "Where to deploy",
          type: "choice",
          required: true,
          choices: [{ value: "prod", label: "Production" }],
        },
      ],
    };
    const manifest = Option.getOrThrow(
      integrationManifestOf({
        ...STORED_MANIFEST,
        messageActions: [{ id: "file-ticket", label: "File a ticket", context: "thread" }],
        commands: [deploy],
      }),
    );

    expect(manifest.commands).toEqual([deploy]);
    expect(manifest.messageActions[0]?.context).toBe("thread");
    expect(Option.getOrThrow(integrationManifestOf(STORED_MANIFEST)).commands).toEqual([]);
  });
});
