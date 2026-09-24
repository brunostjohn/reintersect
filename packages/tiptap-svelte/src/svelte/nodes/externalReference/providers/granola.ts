import type { ExternalReferenceDetails } from "@reintersect/effect/schema";
import type { ReferenceIdentity, ReferenceProvider } from "./types";
import { granolaSlashCommand } from "#svelte/editor/suggestions/slashMenu/granola.ts";
import GranolaIcon from "#svelte/nodes/externalReference/GranolaIcon.svelte";
import GranolaCard from "./GranolaCard.svelte";

const granolaDetails = (details: ExternalReferenceDetails) =>
  details.provider === "granola" ? details : undefined;

export const granolaReferenceProvider: ReferenceProvider = {
  label: "Granola",
  Icon: GranolaIcon,
  Card: GranolaCard,
  typeLabel: () => "note",
  detailLabel: (details) => granolaDetails(details)?.title ?? "",
  detailIdentity: (details): ReferenceIdentity => {
    const granola = granolaDetails(details);

    return {
      identifier: granola?.identifier ?? "",
      url: granola?.url,
      title: granola?.title ?? "",
    };
  },
  chip: ({ attrs }) => ({ text: attrs.title ?? "Granola note", pill: undefined }),
  settingsCopy: {
    connectAction: "Connect or reconnect Granola in workspace settings",
    connectPurpose: "to view this note.",
    adminRequired: "Ask a workspace admin to connect or reconnect Granola to view this note.",
    rateLimited: "Granola request limit reached",
  },
  cardCopy: {
    objectName: "Note",
    inaccessible: "This note isn’t available through this workspace’s Granola connection.",
    removed: "This note is no longer available.",
    removedSettings: true,
  },
  slashCommand: granolaSlashCommand,
};
