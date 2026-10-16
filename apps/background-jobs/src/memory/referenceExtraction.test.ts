import type { ConnectorResourceLink } from "@reintersect/effect/schema";
import type { JSONContent } from "@tiptap/core";
import { describe, expect, it } from "@effect/vitest";
import { normalizeLinkUrl } from "@reintersect/effect/links";
import { Array, HashMap } from "effect";
import {
  canonicalMessageReferences,
  extractMessageReferences,
  REFERENCES_PER_MESSAGE,
} from "#memory/referenceExtraction";

const APP_ORIGIN = "https://rei.localhost";

const PULL_REQUEST_URL = "https://github.com/reintersect/reintersect/pull/12";

const PULL_REQUEST_REF = "github:pr:reintersect/reintersect#12";

const ISSUE_URL = "https://linear.app/reintersect/issue/ABC-123";

const ISSUE_REF = "linear:issue:ABC-123";

const ARTICLE_URL = "https://example.com/articles/digest-window";

const IMAGE_URL = "https://example.com/assets/diagram.png";

const paragraph = (...nodes: ReadonlyArray<JSONContent>): JSONContent => ({
  type: "doc",
  content: [{ type: "paragraph", content: [...nodes] }],
});

const plain = (text: string): JSONContent => ({ type: "text", text });

const linked = (href: string): JSONContent => ({
  type: "text",
  text: href,
  marks: [{ type: "link", attrs: { href } }],
});

const webNode = (type: string, url: string, title: string | null = null): JSONContent => ({
  type,
  attrs: { provider: "web", identifier: normalizeLinkUrl(url), url, title },
});

const pullRequestNode = (type: string): JSONContent => ({
  type,
  attrs: {
    provider: "github",
    identifier: "reintersect/reintersect#12",
    url: PULL_REQUEST_URL,
    title: "Cap the memory window",
  },
});

const extract = (...documents: ReadonlyArray<JSONContent>) =>
  extractMessageReferences({
    appOrigins: [APP_ORIGIN],
    authorMemberId: "member-1",
    documents,
    sourceId: "post-1",
    sourceKind: "post",
  });

const summary = (...documents: ReadonlyArray<JSONContent>) =>
  Array.map(extract(...documents).references, ({ form, link, nodeTitle, position }) => ({
    externalRef: link.externalRef,
    form,
    nodeTitle,
    position,
  }));

describe("extractMessageReferences", () => {
  it("keeps the message source and orders chips and blocks before link marks", () => {
    const message = extract(
      paragraph(linked(ISSUE_URL), plain(" and "), webNode("externalReference", ARTICLE_URL)),
    );

    expect(message).toMatchObject({
      authorMemberId: "member-1",
      sourceId: "post-1",
      sourceKind: "post",
    });
    expect(
      Array.map(message.references, ({ form, link }) => [form, link.provider, link.url]),
    ).toEqual([
      ["chip", "Web", ARTICLE_URL],
      ["link", "Linear", ISSUE_URL],
    ]);
  });

  it("caps each message at twenty references in document order with nodes first", () => {
    const links = Array.makeBy(15, (index) => linked(`https://example.com/link/${index}`));
    const chips = Array.makeBy(10, (index) =>
      webNode("externalReference", `https://example.com/chip/${index}`),
    );
    const { references } = extract(paragraph(...links, ...chips));

    expect(references).toHaveLength(REFERENCES_PER_MESSAGE);
    expect(Array.map(references, ({ link }) => link.url)).toEqual([
      ...Array.makeBy(10, (index) => `https://example.com/chip/${index}`),
      ...Array.makeBy(10, (index) => `https://example.com/link/${index}`),
    ]);
    expect(Array.map(references, ({ position }) => position)).toEqual(
      Array.makeBy(REFERENCES_PER_MESSAGE, (index) => index),
    );
  });

  it("keeps one reference per record, with a block beating a chip and a chip beating a link", () => {
    expect(
      summary(
        paragraph(
          linked(PULL_REQUEST_URL),
          pullRequestNode("externalReference"),
          pullRequestNode("referenceBlock"),
        ),
      ),
    ).toEqual([
      {
        externalRef: PULL_REQUEST_REF,
        form: "block",
        nodeTitle: "Cap the memory window",
        position: 0,
      },
    ]);
    expect(summary(paragraph(linked(ISSUE_URL), linked(ISSUE_URL)))).toEqual([
      { externalRef: ISSUE_REF, form: "link", nodeTitle: null, position: 0 },
    ]);
  });

  it("skips app, media and non-web link marks but keeps a media chip", () => {
    expect(
      summary(
        paragraph(
          linked(`${APP_ORIGIN}/settings/profile`),
          linked(IMAGE_URL),
          linked("mailto:bruno@example.com"),
          webNode("externalReference", IMAGE_URL, "Diagram"),
        ),
      ),
    ).toEqual([
      {
        externalRef: `web:${normalizeLinkUrl(IMAGE_URL)}`,
        form: "chip",
        nodeTitle: "Diagram",
        position: 0,
      },
    ]);
  });

  it("classifies a conversation at a configured app origin as internal", () => {
    const url = `${APP_ORIGIN}/circles/team/conversation/post-2`;
    const { references } = extract(paragraph(linked(url)));

    expect(references).toMatchObject([
      {
        form: "link",
        link: { provider: "Reintersect", externalRef: "reintersect:post:post-2", url },
      },
    ]);
  });

  it("reads the title and the body of a post as one message", () => {
    expect(
      Array.map(
        extract(paragraph(linked(ISSUE_URL)), paragraph(linked(PULL_REQUEST_URL))).references,
        ({ link }) => link.externalRef,
      ),
    ).toEqual([ISSUE_REF, PULL_REQUEST_REF]);
  });
  it("binds an app reference chip by its app identity, never by its link", () => {
    const integrationNode = (url: string): JSONContent => ({
      type: "externalReference",
      attrs: {
        provider: "integration",
        identifier: "app_deploys:deployment:dpl_1",
        url,
        title: "Deploy dpl_1",
      },
    });

    expect(
      summary(
        paragraph(integrationNode(PULL_REQUEST_URL)),
        paragraph(integrationNode("https://deploys.example.com/acme/dpl_1")),
      ),
    ).toStrictEqual([
      {
        externalRef: "integration:app_deploys:deployment:dpl_1",
        form: "chip",
        nodeTitle: "Deploy dpl_1",
        position: 0,
      },
    ]);
    expect(extract(paragraph(integrationNode(PULL_REQUEST_URL))).references[0]?.link).toStrictEqual(
      {
        provider: "Integration",
        externalRef: "integration:app_deploys:deployment:dpl_1",
        url: PULL_REQUEST_URL,
      },
    );
  });
});

describe("canonicalMessageReferences", () => {
  it("rewrites each reference to its canonical record and merges the ones that collapse", () => {
    const message = extract(paragraph(pullRequestNode("externalReference"), linked(ISSUE_URL)));
    const collapsed: ConnectorResourceLink = {
      provider: "Github",
      externalRef: PULL_REQUEST_REF,
      url: PULL_REQUEST_URL,
    };
    const canonical = HashMap.make([PULL_REQUEST_REF, collapsed], [ISSUE_REF, collapsed]);

    expect(
      Array.map(
        canonicalMessageReferences({ canonical, message }).references,
        ({ form, link, position }) => ({ externalRef: link.externalRef, form, position }),
      ),
    ).toEqual([{ externalRef: PULL_REQUEST_REF, form: "chip", position: 0 }]);
  });

  it("drops a reference that did not resolve", () => {
    const message = extract(paragraph(linked(ISSUE_URL)));

    expect(canonicalMessageReferences({ canonical: HashMap.empty(), message }).references).toEqual(
      [],
    );
  });
});
