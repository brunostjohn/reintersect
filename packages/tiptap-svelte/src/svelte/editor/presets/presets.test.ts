// @vitest-environment jsdom

import type { Node as ProseMirrorNode, Schema } from "@tiptap/pm/model";
import { m } from "@reintersect/copy/messages";
import {
  getBaseExtensions,
  INTEGRATION_BLOCK,
  STORY_NODE,
  TABLE_NODE_TYPES,
  TiptapContentTypeSchema,
} from "@reintersect/tiptap/isomorphic";
import { flattenExtensions, getSchema } from "@tiptap/core";
import { Option } from "effect";
import { describe, expect, it, vi } from "vitest";
import { getPresetExtensions } from "./presets";

vi.mock("@reintersect/ui", () => ({}));
vi.mock("@reintersect/ui/video-player", () => ({
  findActiveCue: vi.fn(),
  loadMediaElements: vi.fn(async () => undefined),
  probeVideoFile: vi.fn(),
  VideoController: class MockVideoController {},
  VideoPauseOverlay: vi.fn(),
  VideoReactionMarkers: vi.fn(),
  VideoSurface: vi.fn(),
  VideoTranscriptPanel: vi.fn(),
}));

const tableSpecs = (schema: Schema) =>
  TABLE_NODE_TYPES.flatMap((name) => {
    const spec = schema.nodes[name]?.spec;

    return spec
      ? [
          {
            name,
            content: spec.content,
            group: spec.group,
            tableRole: spec.tableRole,
            isolating: spec.isolating,
            attrs: Object.fromEntries(
              Object.entries(spec.attrs ?? {}).map(([key, attr]) => [key, attr.default]),
            ),
          },
        ]
      : [];
  });

const integrationBlockSpec = (schema: Schema) =>
  Option.map(Option.fromNullable(schema.nodes[INTEGRATION_BLOCK]?.spec), (spec) => ({
    group: spec.group,
    atom: spec.atom,
    selectable: spec.selectable,
    draggable: spec.draggable,
    attrs: Object.fromEntries(
      Object.entries(spec.attrs ?? {}).map(([key, attr]) => [key, attr.default]),
    ),
  }));

describe("editor presets", () => {
  it.each(TiptapContentTypeSchema.literals)(
    "passes onEmptyEscape through the %s preset",
    (type) => {
      const onEmptyEscape = () => true;
      const contexts = new Map();

      const collapseSelectionExtension = getPresetExtensions(type, contexts, {
        onEmptyEscape,
      }).find(({ name }) => name === "collapseSelectionOnEscape");

      expect(collapseSelectionExtension?.options.onEmptyEscape).toBe(onEmptyEscape);
    },
  );

  it.each(TiptapContentTypeSchema.literals)(
    "matches the base schema's agent block registration in the %s preset",
    (type) => {
      const preset = getSchema(getPresetExtensions(type, new Map(), {}));
      const base = getSchema(getBaseExtensions({ type }));

      expect(preset.nodes.agentBlock !== undefined).toBe(base.nodes.agentBlock !== undefined);
    },
  );

  it.each(TiptapContentTypeSchema.literals)(
    "matches the base schema's integration block spec in the %s preset",
    (type) => {
      const preset = getSchema(getPresetExtensions(type, new Map(), {}));
      const base = getSchema(getBaseExtensions({ type }));

      expect(integrationBlockSpec(preset)).toEqual(integrationBlockSpec(base));
    },
  );

  it.each(TiptapContentTypeSchema.literals)(
    "matches the base schema's voice memo registration in the %s preset",
    (type) => {
      const preset = getSchema(getPresetExtensions(type, new Map(), {}));
      const base = getSchema(getBaseExtensions({ type }));

      expect(preset.nodes.voiceMemo?.spec.atom).toBe(base.nodes.voiceMemo?.spec.atom);
    },
  );

  it.each(TiptapContentTypeSchema.literals)(
    "matches the base schema's table nodes in the %s preset",
    (type) => {
      const preset = getSchema(getPresetExtensions(type, new Map(), {}));
      const base = getSchema(getBaseExtensions({ type }));

      expect(tableSpecs(preset)).toEqual(tableSpecs(base));
    },
  );

  it.each(["posts", "comments"] as const)("registers every table node in the %s preset", (type) => {
    const schema = getSchema(getPresetExtensions(type, new Map(), { allowUploads: false }));

    expect(tableSpecs(schema).map(({ name, content }) => ({ name, content }))).toEqual([
      { name: "table", content: "tableRow+" },
      { name: "tableRow", content: "(tableCell | tableHeader)*" },
      { name: "tableHeader", content: "paragraph+" },
      { name: "tableCell", content: "paragraph+" },
    ]);
  });

  it.each(["messages", "agentPrompt", "decisions", "resolutionNote", "title"] as const)(
    "keeps tables out of the %s preset",
    (type) => {
      const extensions = getPresetExtensions(type, new Map(), {});

      expect(tableSpecs(getSchema(extensions))).toEqual([]);
      expect(extensions.map(({ name }) => name)).not.toContain("tablePaste");
    },
  );

  it("adds tables, polls and the circle chat send surface to the messages preset on request", () => {
    const extensions = getPresetExtensions("messages", new Map(), {
      tables: true,
      polls: true,
      sendSurface: "circleChat",
    });
    const schema = getSchema(extensions);
    const sendBehavior = extensions.find(({ name }) => name === "sendBehavior");

    expect(tableSpecs(schema).map(({ name }) => name)).toEqual([...TABLE_NODE_TYPES]);
    expect(schema.nodes.poll).toBeDefined();
    expect(sendBehavior?.options.surface).toBe("circleChat");
  });

  it("keeps polls, quotes and the messages send surface in the default messages preset", () => {
    const extensions = getPresetExtensions("messages", new Map(), {});
    const sendBehavior = extensions.find(({ name }) => name === "sendBehavior");
    const schema = getSchema(extensions);

    expect(schema.nodes.poll).toBeUndefined();
    expect(schema.nodes.quote).toBeUndefined();
    expect(sendBehavior?.options.surface).toBe("messages");
  });

  it("adds quotes and their attributed paste to the messages preset on request", () => {
    const extensions = getPresetExtensions("messages", new Map(), { quotes: true });
    const quote = getSchema(extensions).nodes.quote?.spec;
    const commentQuote = getSchema(
      getPresetExtensions("comments", new Map(), { allowUploads: false }),
    ).nodes.quote?.spec;

    expect(quote).toBeDefined();
    expect({ content: quote?.content, group: quote?.group, atom: quote?.atom }).toEqual({
      content: commentQuote?.content,
      group: commentQuote?.group,
      atom: commentQuote?.atom,
    });
    expect(flattenExtensions(extensions).map(({ name }) => name)).toContain("quotePaste");
  });

  it("keeps tables out of a comments preset that turns them off", () => {
    const extensions = getPresetExtensions("comments", new Map(), {
      allowUploads: false,
      tables: false,
    });

    expect(tableSpecs(getSchema(extensions))).toEqual([]);
    expect(extensions.map(({ name }) => name)).not.toContain("tablePaste");
  });

  it.each(["posts", "comments", "messages"] as const)(
    "registers the integration block as a non-editable atom in the %s preset",
    (type) => {
      const schema = getSchema(getPresetExtensions(type, new Map(), { allowUploads: false }));

      expect(Option.getOrThrow(integrationBlockSpec(schema))).toMatchObject({
        group: "block",
        atom: true,
        selectable: false,
        draggable: false,
      });
    },
  );

  it("keeps the integration block out of a comments preset that turns it off", () => {
    const schema = getSchema(
      getPresetExtensions("comments", new Map(), { allowUploads: false, integrationBlocks: false }),
    );

    expect(Option.isNone(integrationBlockSpec(schema))).toBe(true);
    expect(schema.nodes.externalReference).toBeDefined();
  });

  it("registers the agent block in the comments preset without uploads", () => {
    const schema = getSchema(getPresetExtensions("comments", new Map(), { allowUploads: false }));

    expect(schema.nodes.agentBlock).toBeDefined();
  });

  it("leaves undo to collaboration and installs the story editing plugins", () => {
    const names = flattenExtensions(getPresetExtensions("story", new Map(), {})).map(
      ({ name }) => name,
    );

    expect(names).not.toContain("undoRedo");
    expect(names).not.toContain("trailingNode");
    expect(names).toEqual(
      expect.arrayContaining([
        "hiddenAnchors",
        "storyGateBoundaryGuard",
        "passageAnchors",
        "stripLocalProvenance",
        "globalDragHandle",
        "storyDragGuard",
        "storyAgentPromptKeymap",
        "storyAgentPromptLimit",
        "storyOffstage",
        "storyTitleField",
        "uniqueID",
      ]),
    );
  });

  it("invites writing in the story body and keeps the slash menu out of the title", () => {
    const extensions = getPresetExtensions("story", new Map(), {});
    const schema = getSchema(extensions);
    const placeholder = extensions.find(({ name }) => name === "placeholder")?.options.placeholder;
    const slash = extensions.find(({ name }) => name === "SlashCommand");

    expect(placeholder({ node: schema.node("paragraph"), pos: 0, hasAnchor: true })).toBe(
      m.editor_stories_body_placeholder(),
    );
    expect(slash?.options.excludedNodes).toEqual([STORY_NODE.title]);
  });

  it("drops the drag handle from a read-only story preset", () => {
    const names = flattenExtensions(
      getPresetExtensions("story", new Map(), { editable: false }),
    ).map(({ name }) => name);

    expect(names).not.toContain("globalDragHandle");
    expect(names).not.toContain("storyDragGuard");
    expect(names).toContain("hiddenAnchors");
    expect(names).toContain("storyGateBoundaryGuard");
    expect(names).toContain("passageAnchors");
  });

  it("gives body paragraphs a placeholder and leaves the title to its own", () => {
    const extensions = getPresetExtensions("story", new Map(), { placeholder: "Write the story" });
    const schema = getSchema(extensions);
    const placeholder = extensions.find(({ name }) => name === "placeholder")?.options.placeholder;
    const placeholderFor = (node: ProseMirrorNode) =>
      placeholder({ node, pos: 0, hasAnchor: true });

    expect(placeholderFor(schema.node(STORY_NODE.title))).toBe("");
    expect(placeholderFor(schema.node(STORY_NODE.agentPrompt))).toBe("");
    expect(placeholderFor(schema.node("paragraph"))).toBe("Write the story");
  });

  it("adds /agent to the story slash menu only when the story host can ask", () => {
    const slashKeys = (contexts: Map<unknown, unknown>) =>
      getPresetExtensions("story", contexts, {})
        .find(({ name }) => name === "SlashCommand")
        ?.options.items.map((item: { key?: string }) => item.key);
    const adapter = {
      storyId: "story-1",
      audienceLabel: "Acme",
      useGateLabel: () => ({ current: undefined, status: "notFound" }),
      agentNoun: {
        lower: "agent",
        lowerPlural: "agents",
        title: "Agent",
        titlePlural: "Agents",
        indefinite: "an agent",
      },
      ask: vi.fn(),
    };
    const contextsWith = (value: unknown) =>
      new Map<unknown, unknown>([[Symbol.for("@reintersect/tiptap/story-editor-adapter"), value]]);

    expect(slashKeys(contextsWith(adapter))).toContain("story-agent");
    expect(slashKeys(contextsWith({ ...adapter, ask: undefined }))).not.toContain("story-agent");
    expect(slashKeys(new Map())).not.toContain("story-agent");
  });
});
