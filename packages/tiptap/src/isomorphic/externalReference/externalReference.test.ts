import { getSchema } from "@tiptap/core";
import { generateHTML, generateJSON } from "@tiptap/html/server";
import { Effect, Schema } from "effect";
import { describe, expect, it } from "vitest";
import { hasInteractiveNode, isEmptyContent } from "#isomorphic/contentHelpers.ts";
import { getBaseExtensions } from "#isomorphic/extensions.ts";
import { projectDocumentSegments } from "#isomorphic/projection.ts";
import { validateTiptapDocument } from "#isomorphic/validators.ts";
import { convertToMarkdown, convertToPlainText } from "#server/index.ts";
import {
  ExternalReferenceAttrsSchema,
  externalReferenceText,
  makeExternalReferenceNode,
  parseExternalReferenceUrl,
} from "./attrs.ts";

const attrs = {
  provider: "linear" as const,
  identifier: "REI-123",
  url: "https://linear.app/acme/issue/REI-123/fix#comment-1",
  title: "Fix retries",
};

const document = {
  type: "doc",
  content: [{ type: "paragraph", content: [makeExternalReferenceNode(attrs)] }],
};

describe("external references", () => {
  it("retains issue context in server text and Markdown conversions", async () => {
    expect(await Effect.runPromise(convertToPlainText("agentPrompt", document))).toBe(
      externalReferenceText(attrs),
    );
    const markdown = await Effect.runPromise(convertToMarkdown("agentPrompt", document));
    expect(markdown).toContain(attrs.identifier);
    expect(markdown).toContain(attrs.url);
    expect(markdown).toContain(attrs.title);
  });
  it("keeps a reference-only prompt valid, nonempty, interactive, and readable", async () => {
    expect(
      await Effect.runPromise(validateTiptapDocument({ type: "agentPrompt", document })),
    ).toEqual(document);
    expect(isEmptyContent(document)).toBe(false);
    expect(hasInteractiveNode(document)).toBe(true);
    expect(projectDocumentSegments(document)[0]).toEqual({
      type: "text",
      text: externalReferenceText(attrs),
    });
    expect(
      getSchema(getBaseExtensions({ type: "agentPrompt" }))
        .nodeFromJSON(document)
        .toJSON(),
    ).toEqual(document);
  });

  it("retains issue context before title enrichment", () => {
    expect(externalReferenceText({ ...attrs, title: null })).toBe(`REI-123 (${attrs.url})`);
    expect(parseExternalReferenceUrl(attrs.url)).toEqual({ ...attrs, title: null });
  });

  it.each([
    ["https://github.com/acme/repo", "acme/repo"],
    ["https://github.com/acme/repo/pull/123", "acme/repo#123"],
    ["https://github.com/acme/repo/actions/workflows/ci.yml", "acme/repo/actions/workflows/ci.yml"],
    ["https://github.com/acme/repo/actions/runs/456", "acme/repo/actions/runs/456"],
    ["https://github.com/acme/repo/actions/runs/456/job/789", "acme/repo/actions/runs/456/job/789"],
  ])(
    "preserves minimal GitHub reference identity across document boundaries: %s",
    async (url, identifier) => {
      const githubAttrs = { provider: "github" as const, identifier, url, title: null };
      const githubDocument = {
        type: "doc",
        content: [{ type: "paragraph", content: [makeExternalReferenceNode(githubAttrs)] }],
      };

      const extensions = getBaseExtensions({ type: "agentPrompt" });

      expect(generateJSON(generateHTML(githubDocument, extensions), extensions)).toEqual(
        githubDocument,
      );
      expect(parseExternalReferenceUrl(`${url}?utm_source=tracking`)).toEqual(githubAttrs);
      expect(
        await Effect.runPromise(
          validateTiptapDocument({ type: "agentPrompt", document: githubDocument }),
        ),
      ).toEqual(githubDocument);
      expect(
        getSchema(getBaseExtensions({ type: "agentPrompt" }))
          .nodeFromJSON(githubDocument)
          .toJSON(),
      ).toEqual(githubDocument);
      expect(await Effect.runPromise(convertToPlainText("agentPrompt", githubDocument))).toBe(
        `${identifier} (${url})`,
      );
      expect(await Effect.runPromise(convertToMarkdown("agentPrompt", githubDocument))).toContain(
        url,
      );
      expect(projectDocumentSegments(githubDocument)[0]).toEqual({
        type: "text",
        text: `${identifier} (${url})`,
      });
      expect(
        Schema.is(ExternalReferenceAttrsSchema)({ ...githubAttrs, identifier: "wrong/repo" }),
      ).toBe(false);
      expect(Schema.is(ExternalReferenceAttrsSchema)({ ...githubAttrs, provider: "linear" })).toBe(
        false,
      );
    },
  );

  it("rejects malformed and mismatched persisted identities", () => {
    for (const invalid of [
      { ...attrs, provider: "github" },
      { ...attrs, identifier: "REI-999" },
      { ...attrs, url: "javascript:alert(1)" },
      { ...attrs, url: "https://linear.app/acme/settings" },
      { ...attrs, url: "https://linear.app/acme/issue/REI-123?token=not-canonical" },
    ]) {
      expect(Schema.is(ExternalReferenceAttrsSchema)(invalid)).toBe(false);
      expect(externalReferenceText(invalid)).toBe("");
    }
  });

  it("does not admit issue references into title schemas", async () => {
    const result = await Effect.runPromiseExit(validateTiptapDocument({ type: "title", document }));
    expect(result._tag).toBe("Failure");
  });
});
