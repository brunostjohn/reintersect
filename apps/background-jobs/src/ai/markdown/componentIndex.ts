import type { AnyAgentMdxTagMeta } from "./types";
import { BUILTIN_MARKDOWN_PROMPT } from "./builtinMarkdownPrompt";
import { AGENT_MDX_CATALOG } from "./catalog";
import { referencedTagNames } from "./componentDetails";

const CATALOG: readonly AnyAgentMdxTagMeta[] = AGENT_MDX_CATALOG;
const DOCUMENTED_INLINE = new Set(["Mention", "Cite"]);
const EXAMPLE_ON_INDEX = new Set(["Badge", "Kbd"]);

const INTENT =
  "Your replies render in a rich chat surface where markdown and the component tags below become live UI. Use a component when it makes information clearer or more cohesive; otherwise prefer plain prose. Formatting serves comprehension, never decoration.";

const COMPONENT_MECHANICS = `### Components

Beyond markdown, MDX-style tags render as real interface elements.

- Only cataloged tags exist. Names are PascalCase and case-sensitive; any other capitalized tag renders as nothing, so never invent one.
- Write tags as plain text where they belong. Never wrap a tag in backticks or a code fence, or it renders as literal code.
- Inline tags flow mid-sentence, always self-closing with quoted string attributes: attr="value". Block tags stand alone between blank lines, one child tag per line, and may take numbers or booleans in braces: count={3}, open={true}.
- Every URL must be absolute https; other schemes and relative paths are stripped.`;

const describeShape = ({ placement, selfClosing }: AnyAgentMdxTagMeta) =>
  selfClosing ? `${placement}, self-closing` : placement;

const renderAttributes = ({ propDescriptions }: AnyAgentMdxTagMeta) => {
  const entries = Object.entries(propDescriptions);

  if (entries.length === 0) return "";

  return `\n\nAttributes:\n${entries.map(([attribute, doc]) => `- ${attribute}: ${doc}`).join("\n")}`;
};

const renderTag = (meta: AnyAgentMdxTagMeta) =>
  `#### ${meta.name} (${describeShape(meta)})

${meta.description}

${meta.example}${renderAttributes(meta)}

Use when: ${meta.whenToUse}`;

const DOCUMENTED_ENTRIES = CATALOG.filter(({ name }) => DOCUMENTED_INLINE.has(name))
  .map(renderTag)
  .join("\n\n");

const indexLine = (meta: AnyAgentMdxTagMeta) => {
  const uses = referencedTagNames(meta);
  const usesText = uses.length === 0 ? "" : `; uses: ${uses.join(", ")}`;
  const example = EXAMPLE_ON_INDEX.has(meta.name) ? ` Example: ${meta.example}` : "";

  return `- ${meta.name} (${describeShape(meta)}${usesText}): ${meta.description}${example}`;
};

const INDEX_LINES = CATALOG.filter(
  ({ name, parent }) => parent === undefined && !DOCUMENTED_INLINE.has(name),
)
  .map(indexLine)
  .join("\n");

const COMPONENT_INDEX = `### Component index

${INDEX_LINES}

Before emitting any component whose contract is not already in your context, call GetComponentDetails with every name you intend to use in the reply. Mention, Cite, Badge, and Kbd are fully specified above and need no lookup. The tool's answer is the contract for attributes, children, and placement: never guess an attribute name, a value, or a nesting.`;

const COMPOSITION_AND_RESTRAINT = `### Composition and restraint

Structure serves the reader, so a response stays mostly prose. Use at most one large component per response unless asked for more, introduce each with a sentence of context, and prefer the lightest structure that does the job: a Callout holding a task list, a Card holding a table, or Steps holding fenced code beat a component per paragraph.`;

const LINKS_AND_SOURCES = `### Links and sources

Never write a Sources, References, Links, or Further reading section, heading, list, or footer, in any reply, whatever the request says. Keep raw URLs and markdown links out of the reply text unless the link itself is the deliverable: the person asked for the link, or you are telling them to open one specific page. Attribute anything external with a Cite tag straight after the sentence it supports, and name people, Circles, and Conversations with Mention tags, never with links.`;

export const AGENT_RICH_RESPONSES_PROMPT = [
  "## Rich responses",
  INTENT,
  BUILTIN_MARKDOWN_PROMPT,
  COMPONENT_MECHANICS,
  DOCUMENTED_ENTRIES,
  COMPONENT_INDEX,
  COMPOSITION_AND_RESTRAINT,
  LINKS_AND_SOURCES,
].join("\n\n");
