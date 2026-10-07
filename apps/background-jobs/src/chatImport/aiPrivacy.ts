import type { ChatImportProvider } from "#chatImport/types";
import { withAiPrivacyWhen } from "#ai/discordPrivacy";

export const withImportAiPrivacy = (provider: ChatImportProvider | null) =>
  withAiPrivacyWhen(provider === "discord");
