import type { ExternalReferenceDetails } from "@reintersect/effect/schema";
import type { ReferenceIdentity, ReferenceProvider } from "./types";
import { m } from "@reintersect/copy/messages";
import { granolaSlashCommand } from "#svelte/editor/suggestions/slashMenu/granola.ts";
import GranolaIcon from "#svelte/nodes/externalReference/GranolaIcon.svelte";
import { GranolaBlockBody } from "#svelte/nodes/referenceBlock/bodies/index.ts";
import GranolaCard from "./GranolaCard.svelte";

const granolaDetails = (details: ExternalReferenceDetails) =>
  details.provider === "granola" ? details : undefined;

export const granolaReferenceProvider: ReferenceProvider = {
  label: m.editor_references_granola_provider_label(),
  Icon: GranolaIcon,
  Card: GranolaCard,
  Block: GranolaBlockBody,
  typeLabel: () => m.editor_references_granola_type_note(),
  detailLabel: (details) => granolaDetails(details)?.title ?? "",
  detailIdentity: (details): ReferenceIdentity => {
    const granola = granolaDetails(details);

    return {
      identifier: granola?.identifier ?? "",
      url: granola?.url,
      title: granola?.title ?? "",
    };
  },
  chip: ({ attrs }) => ({
    text: attrs.title ?? m.editor_references_granola_chip_fallback(),
    pill: undefined,
  }),
  settingsCopy: {
    connectAction: m.editor_references_granola_settings_connect_action(),
    connectPurpose: m.editor_references_granola_settings_connect_purpose(),
    adminRequired: m.editor_references_granola_settings_admin_required(),
    rateLimited: m.editor_references_granola_rate_limited(),
  },
  cardCopy: () => ({
    objectName: m.editor_references_granola_object_name(),
    inaccessible: m.editor_references_granola_inaccessible(),
    removed: m.editor_references_granola_removed(),
    removedSettings: true,
  }),
  slashCommand: granolaSlashCommand,
};
