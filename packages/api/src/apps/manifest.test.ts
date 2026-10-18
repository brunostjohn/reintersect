import { Either, Option, Schema } from "effect";
import { describe, expect, it } from "vitest";
import { ReintersectAppManifestSchema } from "./manifest";
import { validateReintersectAppManifest } from "./manifestRules";
import { fallbackPublicSuffixList } from "./publicSuffix";

const block = {
  type: "go-no-go",
  title: "Go / no-go",
  insertable: true,
  reopenable: false,
  props: { type: "object", properties: { service: { type: "string" } }, required: ["service"] },
  state: { type: "object", additionalProperties: false },
  inputs: { vote: { kind: "choice", values: ["go", "no-go"] } },
  sections: ["details"],
  actions: [
    {
      name: "promote",
      args: { type: "object" },
      hints: { readOnly: false, destructive: true, idempotent: false },
      scopes: ["blocks:write"],
      agent: true,
    },
  ],
};

const manifest = {
  schemaVersion: 1,
  name: "Deploys",
  slug: "deploys",
  hosting: "self",
  endpoint: { url: "https://deploys.example.com/reintersect" },
  scopes: ["blocks:write", "references:write"],
  egressHosts: ["api.vercel.com", "*.example.com"],
  domains: ["example.com"],
  env: [{ key: "VERCEL_TOKEN", secret: true, required: true }],
  blocks: [block],
  references: [
    {
      kind: "deployment",
      title: "Deployment",
      patterns: [{ id: "dashboard", pattern: "https://vercel.com/:team/:project/:deploymentId" }],
      searchable: true,
      hasBlock: true,
    },
  ],
  messageActions: [{ id: "summarize", label: "Summarize deploys" }],
  events: ["app.installed", "decision.published"],
};

const decode = Schema.decodeUnknownSync(ReintersectAppManifestSchema);

const validate = (value: unknown) =>
  validateReintersectAppManifest(decode(value), { publicSuffixes: fallbackPublicSuffixList });

const failure = (value: unknown) =>
  Option.match(Either.getLeft(validate(value)), {
    onNone: () => null,
    onSome: (error) => ({ tag: error._tag, reason: error.reason, path: [...error.path] }),
  });

describe("app manifest schema", () => {
  it("decodes a complete manifest", () => {
    expect(decode(manifest)).toEqual(manifest);
  });

  it("rejects excess properties at every level", () => {
    expect(() => decode({ ...manifest, extra: true })).toThrow();
    expect(() => decode({ ...manifest, blocks: [{ ...block, color: "red" }] })).toThrow();
    expect(() =>
      decode({
        ...manifest,
        blocks: [{ ...block, actions: [{ ...block.actions[0], hints: { readOnly: true } }] }],
      }),
    ).toThrow();
  });

  it("keeps request literals closed and patterns in string form", () => {
    expect(() => decode({ ...manifest, scopes: ["blocks:admin"] })).toThrow();
    expect(() => decode({ ...manifest, events: ["block.updated"] })).toThrow();
    expect(() => decode({ ...manifest, schemaVersion: 2 })).toThrow();
    expect(() =>
      decode({
        ...manifest,
        references: [
          {
            ...manifest.references[0],
            patterns: [{ id: "dict", pattern: { hostname: "vercel.com", pathname: "/:id" } }],
          },
        ],
      }),
    ).toThrow();
  });

  it("carries action descriptions, anonymous inputs and a bounded staleAfter", () => {
    const described = {
      ...block,
      staleAfter: 300,
      inputs: { vote: { kind: "choice", values: ["go", "no-go"], anonymous: true } },
      actions: [{ ...block.actions[0], description: "Promote the build to production." }],
    };
    const withBlock = (value: unknown) => ({ ...manifest, blocks: [value] });

    expect(decode(withBlock(described)).blocks[0]).toEqual(described);
    expect(Either.isRight(validate(withBlock(described)))).toBe(true);
    expect(decode(withBlock({ ...described, staleAfter: 60 })).blocks[0]?.staleAfter).toBe(60);
    expect(decode(withBlock({ ...described, staleAfter: 2_592_000 })).blocks[0]?.staleAfter).toBe(
      2_592_000,
    );
    expect(() => decode(withBlock({ ...described, staleAfter: 59 }))).toThrow();
    expect(() => decode(withBlock({ ...described, staleAfter: 2_592_001 }))).toThrow();
    expect(() => decode(withBlock({ ...described, staleAfter: 90.5 }))).toThrow();
    expect(() => decode(withBlock({ ...described, staleAfter: "5m" }))).toThrow();
    expect(() =>
      decode(
        withBlock({
          ...described,
          inputs: { vote: { ...described.inputs.vote, anonymous: "yes" } },
        }),
      ),
    ).toThrow();
    expect(() =>
      decode(withBlock({ ...described, actions: [{ ...described.actions[0], description: " " }] })),
    ).toThrow();
  });

  it("validates structural JSON Schema records", () => {
    expect(() =>
      decode({ ...manifest, blocks: [{ ...block, props: { type: "objectish" } }] }),
    ).toThrow();
    expect(() =>
      decode({ ...manifest, blocks: [{ ...block, props: { required: "service" } }] }),
    ).toThrow();
  });
});

describe("app manifest rules", () => {
  it("returns compiled patterns for a valid manifest", () => {
    const validated = Either.getOrThrow(validate(manifest));

    expect(validated.patterns).toHaveLength(1);
    expect(validated.patterns[0]).toMatchObject({ kind: "deployment", patternId: "dashboard" });
  });

  it("requires an endpoint only for self-hosted apps", () => {
    expect(failure({ ...manifest, endpoint: undefined })).toEqual({
      tag: "ReintersectAppManifestInvalidError",
      reason: "endpoint-required",
      path: ["endpoint"],
    });
    expect(failure({ ...manifest, hosting: "reintersect" })?.reason).toBe("endpoint-unexpected");
  });

  it("rejects duplicates with the offending path", () => {
    expect(failure({ ...manifest, scopes: ["blocks:write", "blocks:write"] })?.path).toEqual([
      "scopes",
      1,
    ]);
    expect(
      failure({ ...manifest, blocks: [{ ...block, sections: ["details", "details"] }] })?.path,
    ).toEqual(["blocks", 0, "sections", 1]);
    expect(
      failure({
        ...manifest,
        blocks: [{ ...block, inputs: { vote: { kind: "choice", values: ["go", "go"] } } }],
      })?.path,
    ).toEqual(["blocks", 0, "inputs", "vote", "values", 1]);
  });

  it("requires action scopes to be declared by the app", () => {
    expect(failure({ ...manifest, scopes: ["references:write"] })).toEqual({
      tag: "ReintersectAppManifestInvalidError",
      reason: "scope-undeclared",
      path: ["blocks", 0, "actions", 0, "scopes", 0],
    });
  });

  it("caps patterns per app and rejects public-suffix egress wildcards", () => {
    const patterns = Array.from({ length: 26 }, (_, index) => ({
      id: `p${index}`,
      pattern: `https://example.com/p${index}/:id`,
    }));
    const references = [
      { ...manifest.references[0], kind: "one", patterns },
      { ...manifest.references[0], kind: "two", patterns },
    ];

    expect(failure({ ...manifest, references })?.reason).toBe("too-many-patterns");
    expect(failure({ ...manifest, egressHosts: ["*.vercel.app"] })).toEqual({
      tag: "ReintersectAppManifestInvalidError",
      reason: "public-suffix-host",
      path: ["egressHosts", 0],
    });
    expect(
      failure({ ...manifest, egressHosts: ["api.vercel.com", "tls://*.vercel.app:443"] }),
    ).toEqual({
      tag: "ReintersectAppManifestInvalidError",
      reason: "public-suffix-host",
      path: ["egressHosts", 1],
    });
  });

  it("accepts socket destinations among the outbound hosts", () => {
    const egressHosts = [
      "api.vercel.com",
      "postgres://db.example.com:5432",
      "tcp://*.cache.example.com:6379",
    ];

    expect(Either.isRight(validate({ ...manifest, egressHosts }))).toBe(true);
    expect(() => decode({ ...manifest, egressHosts: ["db.example.com:5432"] })).toThrow();
  });

  it("rejects JSON Schemas that refer to themselves or expand past the budget", () => {
    const levels = Object.fromEntries(
      Array.from({ length: 8 }, (_, level) => [
        `L${level}`,
        level === 7
          ? { type: "string" }
          : { allOf: Array.from({ length: 10 }, () => ({ $ref: `#/$defs/L${level + 1}` })) },
      ]),
    );
    const bomb = {
      type: "object",
      properties: { title: { $ref: "#/$defs/L0" } },
      $defs: levels,
    };
    const recursive = {
      type: "object",
      properties: { children: { type: "array", items: { $ref: "#" } } },
    };
    const wide = {
      type: "object",
      properties: { pick: { enum: Array.from({ length: 4900 }, (_, index) => index) } },
    };
    const withAction = (args: unknown) => ({
      ...manifest,
      blocks: [{ ...block, actions: [{ ...block.actions[0], args }] }],
    });

    expect(failure({ ...manifest, blocks: [{ ...block, props: bomb }] })).toEqual({
      tag: "ReintersectAppManifestInvalidError",
      reason: "schema-too-complex",
      path: ["blocks", 0, "props"],
    });
    expect(failure(withAction(recursive))).toEqual({
      tag: "ReintersectAppManifestInvalidError",
      reason: "schema-too-complex",
      path: ["blocks", 0, "actions", 0, "args"],
    });
    expect(
      failure({ ...manifest, installConfig: { $ref: "https://example.com/s.json" } })?.path,
    ).toEqual(["installConfig"]);
    expect(failure({ ...manifest, blocks: [{ ...block, props: wide }] })).toBeNull();
    expect(
      failure({
        ...manifest,
        blocks: Array.from({ length: 11 }, (_, index) => ({
          ...block,
          type: `wide-${index}`,
          props: wide,
        })),
      }),
    ).toEqual({
      tag: "ReintersectAppManifestInvalidError",
      reason: "schema-too-complex",
      path: ["blocks", 10, "props"],
    });
  });

  it("validates commands, their options and message action context", () => {
    const deploy = {
      name: "deploy",
      description: "Deploy a service",
      options: [
        {
          name: "env",
          description: "Environment",
          type: "choice",
          required: true,
          choices: [
            { value: "prod", label: "Production" },
            { value: "staging", label: "Staging" },
          ],
        },
        {
          name: "build",
          description: "Build",
          type: "appObject",
          required: false,
          objectKind: "deployment",
        },
      ],
    };
    const withCommands = (commands: unknown) => ({
      ...manifest,
      commands,
      messageActions: [{ id: "summarize", label: "Summarize deploys", context: "thread" }],
    });
    const option = (changes: object) => [
      { ...deploy, options: [{ ...deploy.options[0], ...changes }] },
    ];

    expect(decode(withCommands([deploy])).commands).toEqual([deploy]);
    expect(failure(withCommands([deploy]))).toBeNull();
    expect(decode(manifest).commands).toBeUndefined();
    expect(() => decode(withCommands([{ ...deploy, name: "Deploy" }]))).toThrow();
    expect(() =>
      decode({ ...manifest, messageActions: [{ id: "a", label: "A", context: "circle" }] }),
    ).toThrow();
    expect(failure(withCommands([deploy, deploy]))?.path).toEqual(["commands", 1]);
    expect(failure(withCommands(option({ type: "string" })))).toEqual({
      tag: "ReintersectAppManifestInvalidError",
      reason: "command-option-choices",
      path: ["commands", 0, "options", 0, "choices"],
    });
    expect(failure(withCommands(option({ choices: undefined })))?.reason).toBe(
      "command-option-choices",
    );
    expect(
      failure(withCommands(option({ type: "appObject", choices: undefined, objectKind: "pr" }))),
    ).toEqual({
      tag: "ReintersectAppManifestInvalidError",
      reason: "command-option-object-kind",
      path: ["commands", 0, "options", 0, "objectKind"],
    });
    expect(
      failure(withCommands([{ ...deploy, options: [deploy.options[1], deploy.options[0]] }])),
    ).toEqual({
      tag: "ReintersectAppManifestInvalidError",
      reason: "command-option-order",
      path: ["commands", 0, "options", 1],
    });
  });

  it("surfaces pattern grammar failures with the manifest path", () => {
    expect(
      failure({
        ...manifest,
        references: [
          {
            ...manifest.references[0],
            patterns: [{ id: "wide", pattern: "https://*.com/:id" }],
          },
        ],
      }),
    ).toEqual({
      tag: "ReintersectAppPatternInvalidError",
      reason: "public-suffix-wildcard",
      path: ["references", 0, "patterns", 0, "pattern"],
    });
  });
});
