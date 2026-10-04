import type { DiscordWizardStep } from "$lib/components/chatImport/discord/types";
import type { ChatImportMethod, ChatImportRow } from "$lib/components/chatImport/types";
import { m } from "@reintersect/copy/messages";
import { discordPeopleHeading } from "$lib/components/chatImport/discord/people/discordPeopleCopy";
import { stepHeading } from "$lib/components/chatImport/wizard/stepCopy";

interface DiscordStepHeadingOptions {
  readonly step: DiscordWizardStep;
  readonly row: ChatImportRow | null;
  readonly source: ChatImportMethod;
  readonly reviewing: boolean;
}

export const discordStepHeading = ({ step, row, source, reviewing }: DiscordStepHeadingOptions) => {
  if (step === "connect") {
    return {
      title: m.chat_import_discord_connect_title(),
      description:
        source === "export"
          ? m.chat_import_discord_connect_description_export()
          : m.chat_import_discord_connect_description(),
    };
  }
  if (step === "people") {
    return discordPeopleHeading({
      source,
      reviewing,
      joinLinkOff: row !== null && row.joinLinkDisabledAt !== null,
    });
  }
  if (step === "announce" && !reviewing) {
    return {
      title: m.chat_import_announce_title(),
      description: m.chat_import_discord_connect_announce_description(),
    };
  }
  if ((step === "export" || step === "done") && source === "oauth") {
    return {
      title: m.chat_import_history_export_title(),
      description: m.chat_import_discord_connect_history_description(),
    };
  }

  return stepHeading({ step, row, everyoneHere: false, reviewing });
};
