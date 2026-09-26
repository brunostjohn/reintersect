import type { ExternalReferenceDetails } from "@reintersect/effect/schema";
import type { ExternalReferenceAttrs } from "@reintersect/tiptap/isomorphic";
import type { ReferenceIdentity, ReferenceProvider } from "./types";
import { m } from "@reintersect/copy/messages";
import {
  parseLinearCycleReferenceUrl,
  parseLinearTargetUrl,
} from "@reintersect/effect/schema/externalReferences";
import { linearSlashCommand } from "#svelte/editor/suggestions/slashMenu/linear.ts";
import LinearIcon from "#svelte/nodes/externalReference/LinearIcon.svelte";
import { LinearBlockBody } from "#svelte/nodes/referenceBlock/bodies/index.ts";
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

  return match
    ? m.editor_references_linear_team_cycle({ team: match[1].toUpperCase(), number: match[2] })
    : undefined;
};

const linearKindOf = (attrs: ExternalReferenceAttrs) => {
  const target = parseLinearTargetUrl(attrs.url);
  const kind = target && "kind" in target ? target.kind : undefined;

  return kind === "project" || kind === "cycle" ? kind : "issue";
};

const LINEAR_TYPE_LABELS = {
  project: m.editor_references_linear_type_project(),
  cycle: m.editor_references_linear_type_cycle(),
  issue: m.editor_references_linear_type_issue(),
} as const;

const cycleIdentifierOf = (url: string | null) =>
  url === null ? undefined : parseLinearCycleReferenceUrl(url)?.identifier;

export const linearReferenceProvider: ReferenceProvider = {
  label: m.editor_references_linear_provider_label(),
  Icon: LinearIcon,
  Card: LinearCard,
  Block: LinearBlockBody,
  typeLabel: (attrs) => LINEAR_TYPE_LABELS[linearKindOf(attrs)],
  detailLabel: (details) => {
    const linear = linearDetails(details);
    if (!linear) return "";
    if (linear.kind === "project") return linear.name ?? linear.id;
    if (linear.kind === "cycle") {
      return (
        cycleLabelOf(cycleIdentifierOf(linear.url)) ??
        linear.name ??
        m.editor_references_linear_cycle_title({ number: linear.number })
      );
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
      (linearKindOf(attrs) === "cycle"
        ? (cycleLabelOf(attrs.identifier) ?? attrs.identifier)
        : attrs.identifier),
    pill: details && isAddressed(details) ? state?.label : undefined,
  }),
  settingsCopy: {
    connectAction: m.editor_references_linear_settings_connect_action(),
    connectPurpose: m.editor_references_linear_settings_connect_purpose(),
    adminRequired: m.editor_references_linear_settings_admin_required(),
    rateLimited: m.editor_references_linear_rate_limited(),
  },
  cardCopy: (attrs) => {
    const kind = linearKindOf(attrs);

    return {
      objectName: m.editor_references_linear_object_name({ kind }),
      inaccessible: m.editor_references_linear_inaccessible({ kind }),
      removed: m.editor_references_linear_removed({ kind }),
      removedSettings: false,
    };
  },
  slashCommand: linearSlashCommand,
};
