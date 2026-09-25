import { m } from "@reintersect/copy/messages";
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
    ? { kind: "webSearch", name: m.connections_web_search_name() }
    : { kind: "connectedApp", name };

export {
  internalToolkitSlug,
  publicToolkitSlug,
  WEB_SEARCH_TOOLKIT_SLUG,
} from "@reintersect/effect/schema";

export const presentConnectionReason = (reason: string | null) => {
  if (reason === null) return null;

  return reason
    .replaceAll(/composio search/giu, m.connections_reason_web_search())
    .replaceAll(/composio connection/giu, m.connections_reason_connection())
    .replaceAll(/composio authorization/giu, m.connections_reason_authorization())
    .replaceAll(/composio/giu, m.connections_reason_connector());
};

export const presentToolkitSummary = <Toolkit extends ToolkitIdentity>(toolkit: Toolkit) => {
  const presentation = presentToolkit(toolkit);
  const description =
    presentation.kind === "webSearch" && "description" in toolkit
      ? { description: m.connections_web_search_description() }
      : {};

  return { ...toolkit, ...description, name: presentation.name };
};
