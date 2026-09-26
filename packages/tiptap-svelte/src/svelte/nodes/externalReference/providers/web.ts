import type { ExternalReferenceDetails } from "@reintersect/effect/schema";
import type { ReferenceProvider } from "./types";
import Globe from "@lucide/svelte/icons/globe";
import { m } from "@reintersect/copy/messages";
import { webReferenceDisplayUrl } from "@reintersect/tiptap/isomorphic";
import WebProviderCard from "./WebProviderCard.svelte";

const webDetails = (details: ExternalReferenceDetails | undefined) =>
  details?.provider === "web" ? details : undefined;

const webTitleOf = (details: ExternalReferenceDetails) => {
  const web = webDetails(details);

  return web ? web.title.trim() || webReferenceDisplayUrl(web.identifier) : "";
};

export const webReferenceProvider: ReferenceProvider = {
  label: m.editor_references_web_provider_label(),
  Icon: Globe,
  Card: WebProviderCard,
  typeLabel: () => m.editor_references_web_type_link(),
  detailLabel: webTitleOf,
  detailIdentity: (details) => {
    const web = webDetails(details);

    return { identifier: web?.identifier ?? "", url: web?.url, title: web?.title ?? "" };
  },
  chip: ({ attrs, details }) => ({
    text:
      webDetails(details)?.title.trim() || attrs.title || webReferenceDisplayUrl(attrs.identifier),
    pill: undefined,
  }),
  settingsCopy: {
    connectAction: m.editor_references_web_settings_connect_action(),
    connectPurpose: m.editor_references_web_settings_connect_purpose(),
    adminRequired: m.editor_references_web_settings_admin_required(),
    rateLimited: m.editor_references_web_rate_limited(),
  },
  cardCopy: () => ({
    objectName: m.editor_references_web_object_name(),
    inaccessible: m.editor_references_web_inaccessible(),
    removed: m.editor_references_web_removed(),
    removedSettings: false,
  }),
};
