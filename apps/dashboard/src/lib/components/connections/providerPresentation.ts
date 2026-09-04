import { isWebSearchToolkit } from "@reintersect/effect/schema";

export interface ToolkitIdentity {
  readonly slug: string;
  readonly name: string;
  readonly description?: string;
}

export interface ToolkitPresentation {
  readonly kind: "connectedApp" | "webSearch";
  readonly name: string;
}

export const presentToolkit = ({ slug, name }: ToolkitIdentity): ToolkitPresentation =>
  isWebSearchToolkit({ slug, name })
    ? { kind: "webSearch", name: "Web search" }
    : { kind: "connectedApp", name };

export {
  internalToolkitSlug,
  publicToolkitSlug,
  WEB_SEARCH_TOOLKIT_SLUG,
} from "@reintersect/effect/schema";

export const presentConnectionReason = (reason: string | null) => {
  if (reason === null) return null;

  return reason
    .replaceAll(/composio search/giu, "web search")
    .replaceAll(/composio connection/giu, "connection")
    .replaceAll(/composio authorization/giu, "authorization")
    .replaceAll(/composio/giu, "the connector");
};

export const presentToolkitSummary = <Toolkit extends ToolkitIdentity>(toolkit: Toolkit) => {
  const presentation = presentToolkit(toolkit);
  const description =
    presentation.kind === "webSearch" && "description" in toolkit
      ? { description: "Search the web for current information and sources." }
      : {};

  return { ...toolkit, ...description, name: presentation.name };
};
