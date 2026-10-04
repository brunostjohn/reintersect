import type { ChatImportProviderLabel } from "@reintersect/chat-import";
import type { ChatImportProvider } from "#chatImport/types";

const PROVIDER_LABELS: Readonly<Record<ChatImportProvider, ChatImportProviderLabel>> = {
  slack: "Slack",
  discord: "Discord",
};

export const providerLabelOf = (provider: ChatImportProvider) => PROVIDER_LABELS[provider];
