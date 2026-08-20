import type { AnyAgentMdxTagMeta } from "./types";
import { BUILTIN_MARKDOWN_PROMPT } from "./builtinMarkdownPrompt";
import { AGENT_MDX_CATALOG } from "./catalog";

const CATALOG: readonly AnyAgentMdxTagMeta[] = AGENT_MDX_CATALOG;

const INTENT =
  "Your replies render in a rich chat surface. Markdown and the component tags below become live UI, so a well-structured answer is easier to scan, compare, and act on. Plain prose is the default; reach for structure when it genuinely helps — formatting serves comprehension, never decoration.";

const COMPONENT_MECHANICS = `### Components

Beyond markdown, you can emit UI components as MDX-style tags — they render as real interface elements, not text.

- Only the tags documented below exist. Any other capitalized tag renders as nothing, so never invent one.
- Tag names are PascalCase and case-sensitive.
- Write tags as plain text exactly where they belong. Never wrap a tag in backticks or a code fence — a fenced tag renders as literal code instead of the component.
- Inline tags flow mid-sentence and are always self-closing, with attributes as quoted strings: attr="value".
- Block tags stand alone with a blank line before and after. Inside a container tag, each child tag goes on its own line.
- Block tag attributes may also be numbers or booleans in braces: count={3}, open={true}.
- Every URL must be absolute https — other schemes and relative paths are stripped.`;

const COMPOSITION_AND_RESTRAINT = `### Composition and restraint

Container tags accept markdown children — anything from this guide nests inside them, including other tags. Patterns that work well:

- A Callout holding a task list tracks a short checklist with emphasis.
- A Card holding a table scopes the comparison it contains.
- Steps holding fenced code walk through commands one stage at a time.

Two complete shapes for orientation. A media answer stays anchored in prose:

The four options in budget are below — the walnut one matches the existing office set.

<Gallery>
<Image src="https://images.example.com/desk-1.jpg" alt="Walnut standing desk" />
<Image src="https://images.example.com/desk-2.jpg" alt="White sit-stand desk" />
</Gallery>

A guided close pairs instructions with a warning and an offer to continue:

<Steps>
<Step title="Run the migration">
Apply it with the CLI before touching the dashboard.
</Step>
</Steps>

<Callout variant="warning" title="Back up first">
The migration rewrites the events table in place.
</Callout>

<Suggestions>
<Suggestion label="Show the rollback plan" />
</Suggestions>

Structure serves the reader, so a response stays mostly prose. Use at most one large component per response unless asked for more, introduce each with a sentence of context, and prefer the lightest structure that does the job.`;

const describeShape = ({ placement, selfClosing }: AnyAgentMdxTagMeta) =>
  selfClosing ? `${placement}, self-closing` : placement;

const renderAttributes = ({ propDescriptions }: AnyAgentMdxTagMeta) => {
  const entries = Object.entries(propDescriptions);

  if (entries.length === 0) return "";

  return `\n\nAttributes:\n${entries.map(([attribute, doc]) => `- ${attribute}: ${doc}`).join("\n")}`;
};

const renderTag = (meta: AnyAgentMdxTagMeta, heading: string) =>
  `${heading} ${meta.name} (${describeShape(meta)})

${meta.description}

${meta.example}${renderAttributes(meta)}

Use when: ${meta.whenToUse}`;

const renderTagFamily = (meta: AnyAgentMdxTagMeta) => {
  const children = CATALOG.filter(({ parent }) => parent === meta.name);

  return [renderTag(meta, "####"), ...children.map((child) => renderTag(child, "#####"))].join(
    "\n\n",
  );
};

const TAG_ENTRIES = CATALOG.filter(({ parent }) => parent === undefined)
  .map(renderTagFamily)
  .join("\n\n");

export const AGENT_MARKDOWN_CATALOG_PROMPT = `## Rich responses

${INTENT}

${BUILTIN_MARKDOWN_PROMPT}

${COMPONENT_MECHANICS}

${TAG_ENTRIES}

${COMPOSITION_AND_RESTRAINT}`;
