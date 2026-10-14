import type { ConversationType } from "@reintersect/database/browser";
import type { Component } from "svelte";
import type { SVGAttributes } from "svelte/elements";
import Bot from "@lucide/svelte/icons/bot";
import { ClaudeIcon, OpenAIIcon } from "@reintersect/ui";

type AgentGlyphProps = Pick<
  SVGAttributes<SVGSVGElement>,
  "class" | "role" | "aria-hidden" | "aria-label"
> & { readonly "data-agent-glyph"?: string };

const AGENT_GLYPHS: Readonly<Record<ConversationType, Component<AgentGlyphProps>>> = {
  reintersect: Bot,
  claudeCode: ClaudeIcon,
  codex: OpenAIIcon,
};

export const agentGlyph = (kind: ConversationType | null | undefined) =>
  AGENT_GLYPHS[kind ?? "reintersect"];
