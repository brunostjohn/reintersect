import type { ChatImportProvider } from "$lib/components/chatImport/types";
import type { ProviderScope } from "./types";
import { m } from "@reintersect/copy/messages";
import { Array, Match } from "effect";

export const providerScope = (providers: ReadonlyArray<ChatImportProvider>): ProviderScope => {
  const slack = Array.contains(providers, "slack");
  const discord = Array.contains(providers, "discord");

  if (slack && discord) return "both";

  return discord ? "discord" : "slack";
};

export const startImportCopy = (providers: ReadonlyArray<ChatImportProvider>) =>
  Match.value(providerScope(providers)).pipe(
    Match.when("both", () => ({
      heading: m.settings_imports_start_heading_both(),
      title: m.settings_imports_start_title_both(),
      description: m.settings_imports_start_description_both(),
    })),
    Match.when("discord", () => ({
      heading: m.settings_imports_latest_heading({ provider: "discord" }),
      title: m.settings_imports_start_title_discord(),
      description: m.settings_imports_start_description_discord(),
    })),
    Match.when("slack", () => ({
      heading: m.settings_imports_latest_heading({ provider: "slack" }),
      title: m.chat_import_settings_title(),
      description: m.chat_import_settings_description(),
    })),
    Match.exhaustive,
  );

export const archivesCopy = (providers: ReadonlyArray<ChatImportProvider>) =>
  Match.value(providerScope(providers)).pipe(
    Match.when("both", () => ({
      title: m.settings_imports_archives_heading_both(),
      description: m.settings_imports_archives_description_both(),
    })),
    Match.when("discord", () => ({
      title: m.settings_imports_archives_heading_discord(),
      description: m.settings_imports_archives_description_discord(),
    })),
    Match.when("slack", () => ({
      title: m.chat_import_done_archives_label(),
      description: m.settings_imports_archives_description(),
    })),
    Match.exhaustive,
  );
