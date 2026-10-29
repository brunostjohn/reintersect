import type { ExternalReferenceDetails } from "@reintersect/effect/schema/externalReferences";
import type { ReferenceProvider } from "./types";
import MessageSquare from "@lucide/svelte/icons/message-square";
import { m } from "@reintersect/copy/messages";
import {
  REINTERSECT_REFERENCE_LABELS,
  ReintersectReferenceKindSchema,
} from "@reintersect/effect/schema/connectorResources";
import { storyReferenceTitle } from "@reintersect/tiptap/isomorphic";
import { Option, Schema } from "effect";
import {
  ReintersectBlockBody,
  ReintersectBlockTitle,
} from "#svelte/nodes/referenceBlock/bodies/index.ts";
import ReintersectChipIcon from "./ReintersectChipIcon.svelte";
import ReintersectProviderCard from "./ReintersectProviderCard.svelte";

const isReintersectKind = Schema.is(ReintersectReferenceKindSchema);

const reintersectKindOf = (identifier: string) => {
  const kind = identifier.slice(0, identifier.indexOf(":"));

  return isReintersectKind(kind) ? kind : "post";
};

const reintersectDetails = (details: ExternalReferenceDetails) =>
  details.provider === "reintersect" ? details : undefined;

const NEUTRAL_IDENTITY_KINDS: ReadonlySet<string> = new Set([
  "message",
  "story",
  "person",
  "circle",
]);

export const reintersectReferenceProvider: ReferenceProvider = {
  label: m.editor_references_reintersect_provider_label(),
  Icon: MessageSquare,
  ChipIcon: ReintersectChipIcon,
  Card: ReintersectProviderCard,
  Block: ReintersectBlockBody,
  BlockTitle: ReintersectBlockTitle,
  typeLabel: (attrs) => REINTERSECT_REFERENCE_LABELS[reintersectKindOf(attrs.identifier)],
  detailLabel: (details) => {
    const reintersect = reintersectDetails(details);
    if (!reintersect) return "";
    if (reintersect.kind === "message") return REINTERSECT_REFERENCE_LABELS.message;
    if (reintersect.kind === "story" && reintersect.access === "full")
      return Option.getOrElse(
        storyReferenceTitle(reintersect),
        () => REINTERSECT_REFERENCE_LABELS.story,
      );

    const title = reintersect.access === "full" ? reintersect.title.trim() : "";

    return title || REINTERSECT_REFERENCE_LABELS[reintersect.kind];
  },
  detailIdentity: (details) => {
    const reintersect = reintersectDetails(details);

    return {
      identifier: reintersect ? `${reintersect.kind}:${reintersect.identifier}` : "",
      url: reintersect?.url,
      title:
        reintersect && NEUTRAL_IDENTITY_KINDS.has(reintersect.kind)
          ? REINTERSECT_REFERENCE_LABELS[reintersect.kind]
          : reintersectReferenceProvider.detailLabel(details),
    };
  },
  chip: ({ attrs }) => ({
    text: attrs.title ?? REINTERSECT_REFERENCE_LABELS[reintersectKindOf(attrs.identifier)],
    pill: undefined,
  }),
  settingsCopy: {
    connectAction: m.editor_references_reintersect_settings_connect_action(),
    connectPurpose: m.editor_references_reintersect_settings_connect_purpose(),
    adminRequired: m.editor_references_reintersect_settings_admin_required(),
    rateLimited: m.editor_references_reintersect_rate_limited(),
  },
  cardCopy: (attrs) => {
    const objectName = REINTERSECT_REFERENCE_LABELS[reintersectKindOf(attrs.identifier)];
    const noun = objectName.toLowerCase();

    return {
      objectName,
      inaccessible: m.editor_references_reintersect_inaccessible({ noun }),
      removed: m.editor_references_reintersect_removed({ noun }),
      removedSettings: false,
    };
  },
};
