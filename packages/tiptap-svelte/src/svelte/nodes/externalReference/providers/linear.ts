import type { ExternalReferenceDetails } from "@reintersect/effect/schema";
import type { ReferenceIdentity, ReferenceProvider } from "./types";
import {
  parseLinearCycleReferenceUrl,
  parseLinearTargetUrl,
} from "@reintersect/effect/schema/externalReferences";
import { linearSlashCommand } from "#svelte/editor/suggestions/slashMenu/linear.ts";
import LinearIcon from "#svelte/nodes/externalReference/LinearIcon.svelte";
import LinearCard from "./LinearCard.svelte";

const LINEAR_CYCLE_IDENTITY = /^([A-Za-z][A-Za-z0-9]*)-([1-9][0-9]*)$/;

const linearDetails = (details: ExternalReferenceDetails) =>
  details.provider === "linear" ? details : undefined;

const isAddressed = (details: ExternalReferenceDetails) => {
  const linear = linearDetails(details);

  return linear?.kind === "project" || linear?.kind === "cycle";
};

const cycleLabelOf = (identifier: string | undefined) => {
  const match = identifier === undefined ? null : LINEAR_CYCLE_IDENTITY.exec(identifier);

  return match ? `${match[1].toUpperCase()} cycle ${match[2]}` : undefined;
};

const cycleIdentifierOf = (url: string | null) =>
  url === null ? undefined : parseLinearCycleReferenceUrl(url)?.identifier;

export const linearReferenceProvider: ReferenceProvider = {
  label: "Linear",
  Icon: LinearIcon,
  Card: LinearCard,
  typeLabel: (attrs) => {
    const target = parseLinearTargetUrl(attrs.url);
    const kind = target && "kind" in target ? target.kind : undefined;

    return kind === "project" || kind === "cycle" ? kind : "issue";
  },
  detailLabel: (details) => {
    const linear = linearDetails(details);
    if (!linear) return "";
    if (linear.kind === "project") return linear.name ?? linear.id;
    if (linear.kind === "cycle") {
      return cycleLabelOf(cycleIdentifierOf(linear.url)) ?? linear.name ?? `Cycle ${linear.number}`;
    }

    return linear.title;
  },
  detailIdentity: (details): ReferenceIdentity => {
    const linear = linearDetails(details);
    const title = linearReferenceProvider.detailLabel(details);
    if (!linear) return { identifier: "", url: undefined, title };
    if (linear.kind === "cycle") {
      return {
        identifier: cycleIdentifierOf(linear.url) ?? linear.id,
        url: linear.url ?? "",
        title,
      };
    }

    return linear.kind === "project"
      ? { identifier: linear.id, url: linear.url ?? "", title }
      : { identifier: linear.identifier, url: linear.url, title };
  },
  chip: ({ attrs, details, state }) => ({
    text:
      attrs.title ??
      (linearReferenceProvider.typeLabel(attrs) === "cycle"
        ? (cycleLabelOf(attrs.identifier) ?? attrs.identifier)
        : attrs.identifier),
    pill: details && isAddressed(details) ? state?.label : undefined,
  }),
  settingsCopy: {
    connectAction: "Connect or reconnect Linear in workspace settings",
    connectPurpose: "to view this issue.",
    adminRequired: "Ask a workspace admin to connect or reconnect Linear to view this issue.",
    rateLimited: "Linear request limit reached",
  },
  cardCopy: {
    objectName: "Issue",
    inaccessible: "This issue isn’t available through this workspace’s Linear connection.",
    removed: "This issue is no longer available in Linear.",
    removedSettings: false,
  },
  slashCommand: linearSlashCommand,
};
