import { Option, Schema } from "effect";
import { describe, expect, it } from "vitest";
import {
  connectorLinkOfTarget,
  connectorResourceProviderOfTarget,
  externalRefOfTarget,
  integrationProviderOfTarget,
  parseConnectorResourceUrl,
  targetOfConnectorResource,
} from "./connectorReferences";
import {
  ExternalReferenceTarget,
  parseExternalReferenceUrl,
  parseReintersectReferenceLocation,
  parseReintersectReferenceUrl,
  parseWebReferenceUrl,
} from "./externalReferences";

const targetOf = (url: string) => {
  const target = parseExternalReferenceUrl(url);
  if (!target) throw new Error(`no target for ${url}`);

  return target;
};

describe("externalRefOfTarget", () => {
  it.each([
    ["https://github.com/acme/widgets", "github:repo:acme/widgets"],
    ["https://github.com/acme/widgets/pull/42", "github:pr:acme/widgets#42"],
    [
      "https://github.com/acme/widgets/actions/workflows/ci.yml",
      "github:workflow:acme/widgets:ci.yml",
    ],
    ["https://github.com/acme/widgets/actions/runs/456", "github:run:acme/widgets:456"],
    [
      "https://github.com/acme/widgets/actions/runs/456/attempts/2",
      "github:run:acme/widgets:456:2",
    ],
    ["https://github.com/acme/widgets/actions/runs/456/job/789", "github:job:acme/widgets:456:789"],
    ["https://github.com/acme/widgets/issues/42", "github:issue:acme/widgets#42"],
    [
      "https://github.com/acme/widgets/blob/dev/src/deep/index.ts",
      "github:file:acme/widgets:dev:src/deep/index.ts",
    ],
    ["https://linear.app/acme/issue/ABC-123", "linear:issue:ABC-123"],
    ["https://linear.app/acme/project/memory-extras-f66c7ae332ee", "linear:project:f66c7ae332ee"],
    ["https://linear.app/acme/team/ENG/cycle/12", "linear:cycle:ENG-12"],
    ["https://notes.granola.ai/d/not_1d3tmYTlCICgjy", "granola:note:not_1d3tmYTlCICgjy"],
    [
      "https://notes.granola.ai/d/b383cc51-5acb-4218-81ce-b4ad668881e1",
      "granola:doc:b383cc51-5acb-4218-81ce-b4ad668881e1",
    ],
    [
      "https://notes.granola.ai/t/7c874ba8-daeb-4dd2-b395-5ee2d4c55118",
      "granola:share:7c874ba8-daeb-4dd2-b395-5ee2d4c55118",
    ],
  ])("takes %s to one reference and back to one target", (url, externalRef) => {
    const target = targetOf(url);
    const link = connectorLinkOfTarget(target);

    expect(Schema.is(ExternalReferenceTarget)(target)).toBe(true);
    expect(externalRefOfTarget(target)).toBe(externalRef);
    expect(link.externalRef).toBe(externalRef);
    expect(link.url).toBe(target.url);
    expect(targetOfConnectorResource(link)).toStrictEqual(Option.some(target));
  });

  it("names the integration provider each reference belongs to", () => {
    expect(connectorLinkOfTarget(targetOf("https://github.com/acme/widgets")).provider).toBe(
      "Github",
    );
    expect(
      connectorLinkOfTarget(targetOf("https://linear.app/acme/team/ENG/cycle/12")).provider,
    ).toBe("Linear");
    expect(
      connectorLinkOfTarget(targetOf("https://notes.granola.ai/d/not_1d3tmYTlCICgjy")).provider,
    ).toBe("Granola");
  });
});

describe("parseConnectorResourceUrl", () => {
  it("reads a pull request and drops its query", () => {
    expect(
      parseConnectorResourceUrl("https://github.com/reintersect/reintersect/pull/12"),
    ).toStrictEqual(
      Option.some({
        provider: "Github",
        externalRef: "github:pr:reintersect/reintersect#12",
        url: "https://github.com/reintersect/reintersect/pull/12",
      }),
    );
    expect(
      parseConnectorResourceUrl(
        "https://github.com/reintersect/reintersect/pull/12/files?diff=split#discussion_r1",
      ),
    ).toStrictEqual(
      Option.some({
        provider: "Github",
        externalRef: "github:pr:reintersect/reintersect#12",
        url: "https://github.com/reintersect/reintersect/pull/12/files#discussion_r1",
      }),
    );
  });

  it("reads a Linear issue with and without its slug", () => {
    expect(parseConnectorResourceUrl("https://linear.app/reintersect/issue/ABC-123")).toStrictEqual(
      Option.some({
        provider: "Linear",
        externalRef: "linear:issue:ABC-123",
        url: "https://linear.app/reintersect/issue/ABC-123",
      }),
    );
    expect(
      parseConnectorResourceUrl(
        "https://linear.app/reintersect/issue/ABC-123/connector-memories?utm=slack#comment-1",
      ),
    ).toStrictEqual(
      Option.some({
        provider: "Linear",
        externalRef: "linear:issue:ABC-123",
        url: "https://linear.app/reintersect/issue/ABC-123/connector-memories#comment-1",
      }),
    );
  });

  it("reads a Granola note link on any granola.ai host", () => {
    const expected = Option.some({
      provider: "Granola",
      externalRef: "granola:note:not_1d3tmYTlCICgjy",
      url: "https://notes.granola.ai/d/not_1d3tmYTlCICgjy",
    });

    expect(
      parseConnectorResourceUrl("https://notes.granola.ai/d/not_1d3tmYTlCICgjy"),
    ).toStrictEqual(expected);
    expect(parseConnectorResourceUrl("https://granola.ai/d/not_1d3tmYTlCICgjy/")).toStrictEqual(
      expected,
    );
    expect(
      parseConnectorResourceUrl("https://app.granola.ai/d/not_1d3tmYTlCICgjy?ref=slack"),
    ).toStrictEqual(expected);
  });

  it("reads a Granola share link as the document behind it", () => {
    const expected = Option.some({
      provider: "Granola",
      externalRef: "granola:doc:b383cc51-5acb-4218-81ce-b4ad668881e1",
      url: "https://notes.granola.ai/d/b383cc51-5acb-4218-81ce-b4ad668881e1",
    });

    expect(
      parseConnectorResourceUrl("https://notes.granola.ai/d/b383cc51-5acb-4218-81ce-b4ad668881e1"),
    ).toStrictEqual(expected);
    expect(
      parseConnectorResourceUrl(
        "https://notes.granola.ai/d/B383CC51-5ACB-4218-81CE-B4AD668881E1/?ref=slack",
      ),
    ).toStrictEqual(expected);
  });

  it("reads a Granola share token link as the document its uuid names", () => {
    const expected = Option.some({
      provider: "Granola",
      externalRef: "granola:doc:76a445dd-02aa-4c11-8b6c-f329655ef0a8",
      url: "https://notes.granola.ai/d/76a445dd-02aa-4c11-8b6c-f329655ef0a8",
    });

    expect(
      parseConnectorResourceUrl(
        "https://notes.granola.ai/t/76a445dd-02aa-4c11-8b6c-f329655ef0a8-00b881l8",
      ),
    ).toStrictEqual(expected);
    expect(
      parseConnectorResourceUrl(
        "https://notes.granola.ai/t/76A445DD-02AA-4C11-8B6C-F329655EF0A8-00b881l8/?utm_source=granola-app",
      ),
    ).toStrictEqual(expected);
  });

  it("reads a bare Granola share token link as the token it carries", () => {
    const expected = Option.some({
      provider: "Granola",
      externalRef: "granola:share:7c874ba8-daeb-4dd2-b395-5ee2d4c55118",
      url: "https://notes.granola.ai/t/7c874ba8-daeb-4dd2-b395-5ee2d4c55118",
    });

    expect(
      parseConnectorResourceUrl("https://notes.granola.ai/t/7c874ba8-daeb-4dd2-b395-5ee2d4c55118"),
    ).toStrictEqual(expected);
    expect(
      parseConnectorResourceUrl(
        "https://notes.granola.ai/t/7C874BA8-DAEB-4DD2-B395-5EE2D4C55118/?utm_medium=embedded",
      ),
    ).toStrictEqual(expected);
  });

  it.each([
    "https://notes.granola.ai/not_1d3tmYTlCICgjy",
    "https://notgranola.ai/d/not_1d3tmYTlCICgjy",
    "https://notes.granola.ai/d/fabia-moment-vol-3",
    "https://notes.granola.ai/t/fabia-moment-vol-3",
    "https://github.com/reintersect/reintersect/issues",
    "https://github.com/reintersect/reintersect/commit/8814abc",
    "https://github.com/reintersect/reintersect/tree/dev/packages",
    "https://gitlab.com/reintersect/rei/pull/12",
    "https://linear.app/reintersect/issue",
    "https://linear.app/reintersect/settings",
    "github.com/reintersect/reintersect/pull/12",
  ])("refuses %s", (url) => {
    expect(parseConnectorResourceUrl(url)).toStrictEqual(Option.none());
  });
});

describe("targetOfConnectorResource", () => {
  it("keeps a canonicalised Granola note record pointing at the document a node carries", () => {
    const url = "https://notes.granola.ai/d/b383cc51-5acb-4218-81ce-b4ad668881e1";

    expect(
      targetOfConnectorResource({
        provider: "Granola",
        externalRef: "granola:note:not_1d3tmYTlCICgjy",
        url,
      }),
    ).toStrictEqual(Option.some(targetOf(url)));
  });

  it("matches a meeting record against the note url it was synced from", () => {
    const url = "https://notes.granola.ai/d/not_1d3tmYTlCICgjy";

    expect(
      targetOfConnectorResource({
        provider: "Granola",
        externalRef: "granola:meeting:not_1d3tmYTlCICgjy:2026-09-17",
        url,
      }),
    ).toStrictEqual(Option.some(targetOf(url)));
  });

  it.each([
    {
      case: "a reference the url does not name",
      provider: "Github" as const,
      externalRef: "github:pr:acme/widgets#43",
      url: "https://github.com/acme/widgets/pull/42",
    },
    {
      case: "a provider the url does not belong to",
      provider: "Linear" as const,
      externalRef: "github:pr:acme/widgets#42",
      url: "https://github.com/acme/widgets/pull/42",
    },
    {
      case: "a Granola note record naming a different note",
      provider: "Granola" as const,
      externalRef: "granola:note:not_1d3tmYTlCICgjy",
      url: "https://notes.granola.ai/d/not_YIIGhgcwCeuFNT",
    },
    {
      case: "a url no provider recognises",
      provider: "Github" as const,
      externalRef: "github:pr:acme/widgets#42",
      url: "https://example.test/acme/widgets/pull/42",
    },
  ])("returns None for $case", ({ externalRef, provider, url }) => {
    expect(targetOfConnectorResource({ provider, externalRef, url })).toStrictEqual(Option.none());
  });
});

describe("web and Reintersect targets", () => {
  const conversation = "https://app.reintersect.com/circles/eng/conversation/post_1";

  it.each([
    [
      parseWebReferenceUrl("https://example.com/a?utm_source=x#top"),
      "web:https://example.com/a",
      "Web",
    ],
    [parseReintersectReferenceUrl(conversation), "reintersect:post:post_1", "Reintersect"],
    [
      parseReintersectReferenceUrl("https://app.reintersect.com/circles/eng#chat-message_1"),
      "reintersect:message:message_1",
      "Reintersect",
    ],
    [
      parseReintersectReferenceUrl(`${conversation}#decision-dec_1`),
      "reintersect:decision:dec_1",
      "Reintersect",
    ],
    [
      parseReintersectReferenceUrl("https://app.reintersect.com/agents/conv_1"),
      "reintersect:agent:conv_1",
      "Reintersect",
    ],
    [
      parseReintersectReferenceUrl("https://app.reintersect.com/stories/story_1"),
      "reintersect:story:story_1",
      "Reintersect",
    ],
    [
      parseReintersectReferenceLocation("https://app.reintersect.com/people/member_1"),
      "reintersect:person:member_1",
      "Reintersect",
    ],
    [
      parseReintersectReferenceLocation("https://app.reintersect.com/circles/eng"),
      "reintersect:circle:eng",
      "Reintersect",
    ],
  ])("takes %o to %s and back", (target, externalRef, provider) => {
    if (!target) throw new Error("no target");

    const link = connectorLinkOfTarget(target);

    expect(Schema.is(ExternalReferenceTarget)(target)).toBe(true);
    expect(externalRefOfTarget(target)).toBe(externalRef);
    expect(link).toStrictEqual({ provider, externalRef, url: target.url });
    expect(targetOfConnectorResource(link)).toStrictEqual(Option.some(target));
  });

  it("reads a stored Reintersect link on any app host", () => {
    const url = "https://rei.localhost/agents/conv_1";

    expect(
      targetOfConnectorResource({
        provider: "Reintersect",
        externalRef: "reintersect:agent:conv_1",
        url,
      }),
    ).toStrictEqual(
      Option.some({ provider: "reintersect", kind: "agent", identifier: "conv_1", url }),
    );
  });

  it.each([
    {
      provider: "Web" as const,
      externalRef: "web:https://example.com/b",
      url: "https://example.com/a",
    },
    {
      provider: "Github" as const,
      externalRef: "web:https://example.com/a",
      url: "https://example.com/a",
    },
    { provider: "Reintersect" as const, externalRef: "reintersect:post:post_2", url: conversation },
    {
      provider: "Web" as const,
      externalRef: "reintersect:post:post_1",
      url: conversation,
    },
  ])("returns None for $provider $externalRef", (link) => {
    expect(targetOfConnectorResource(link)).toStrictEqual(Option.none());
  });

  it("names each provider", () => {
    expect(connectorResourceProviderOfTarget("web")).toBe("Web");
    expect(connectorResourceProviderOfTarget("reintersect")).toBe("Reintersect");
    expect(integrationProviderOfTarget("granola")).toBe("Granola");
  });

  it("keeps web and Reintersect links out of the provider parser", () => {
    expect(parseConnectorResourceUrl("https://example.com/a")).toStrictEqual(Option.none());
    expect(parseConnectorResourceUrl(conversation)).toStrictEqual(Option.none());
  });
});

describe("integration targets", () => {
  const identifier = "cm8x2k1v40000abcd1234efgh:deployment:dpl_9fJ2kQ";
  const url = "https://vercel.com/acme/web/dpl_9fJ2kQ";
  const target = {
    provider: "integration" as const,
    appId: "cm8x2k1v40000abcd1234efgh",
    kind: "deployment",
    externalId: "dpl_9fJ2kQ",
    identifier,
    url,
  };
  const link = {
    provider: "Integration" as const,
    externalRef: `integration:${identifier}`,
    url,
  };

  it("takes an app reference to one stored ref and back", () => {
    expect(Schema.is(ExternalReferenceTarget)(target)).toBe(true);
    expect(externalRefOfTarget(target)).toBe(`integration:${identifier}`);
    expect(connectorResourceProviderOfTarget("integration")).toBe("Integration");
    expect(connectorLinkOfTarget(target)).toStrictEqual(link);
    expect(targetOfConnectorResource(link)).toStrictEqual(Option.some(target));
  });

  it.each([
    { ...link, url: "http://vercel.com/acme/web/dpl_9fJ2kQ" },
    { ...link, externalRef: "integration:cm8x2k1v40000abcd1234efgh:dpl_9fJ2kQ" },
    { ...link, provider: "Web" as const },
  ])("returns None for $provider $externalRef at $url", (stored) => {
    expect(targetOfConnectorResource(stored)).toStrictEqual(Option.none());
  });

  it("never reads an app reference from an address", () => {
    expect(parseConnectorResourceUrl(url)).toStrictEqual(Option.none());
  });
});
