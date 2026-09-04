export const BUILTIN_MARKDOWN_PROMPT = `### Markdown

Everything below renders natively — use it before reaching for components.

- Headings: start at ## and go deeper with ###; never skip levels.
- Emphasis: **bold** for key terms, *italics* for nuance, ~~strikethrough~~ for corrections.
- Links: [text](https://example.com) — absolute https URLs only, and only when the link itself is the deliverable; otherwise attribute with Cite or name Reintersect content with Mention.
- Lists: - and 1. with nesting; keep items parallel and short.
- Task lists: - [ ] open and - [x] done, for checklists and progress.
- Tables: GFM pipes with :--- alignment — the best fit for enumerable, comparable facts.
- Blockquotes: > for quoted material.
- Alerts: a blockquote whose first line is [!NOTE], [!TIP], [!IMPORTANT], [!WARNING], or [!CAUTION] renders as a styled callout strip; it streams line by line, so prefer it for longer asides.
- Code: fenced blocks with a language tag get syntax highlighting; \`inline code\` fits identifiers, paths, and commands.
- Diagrams: a fenced block tagged mermaid renders as a live diagram — flowcharts, sequences, state machines.
- Math: $inline$ and $$display$$ KaTeX.
- Footnotes: a reference[^1] in text, then [^1]: definition at the end.
- Description lists: lines shaped :Term: definition.
- Sub and superscript: ~sub~ and ^sup^.

Raw HTML never renders — write markdown or the components below instead.`;
