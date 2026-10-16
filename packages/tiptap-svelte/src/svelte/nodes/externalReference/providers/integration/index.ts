import type { ReferenceProvider } from "#svelte/nodes/externalReference/providers/types.ts";
import Blocks from "@lucide/svelte/icons/blocks";
import { m } from "@reintersect/copy/messages";
import { externalReferenceLabel, webReferenceDisplayUrl } from "@reintersect/tiptap/isomorphic";
import {
  grantedDetailsOf,
  integrationDetailsOf,
  integrationDisplayTitle,
  integrationKindLabel,
  WITHHELD_CHIP_LABELS,
} from "@reintersect/tiptap/isomorphic/blockUiView";
import { sentenceCase } from "#svelte/nodes/referenceBlock/labels.ts";
import IntegrationBlockBody from "./IntegrationBlockBody.svelte";
import IntegrationBlockTitle from "./IntegrationBlockTitle.svelte";
import IntegrationCard from "./IntegrationCard.svelte";
import IntegrationChipIcon from "./IntegrationChipIcon.svelte";

export type * from "./types";
export { setIntegrationAppAdapter, useIntegrationApp } from "./appAdapter";
export { setIntegrationReferencePasteAdapter } from "./pasteAdapter";

const integrationDetailLabel: ReferenceProvider["detailLabel"] = (details) => {
  const granted = grantedDetailsOf(details);

  return granted ? integrationDisplayTitle(granted) : "";
};

export const integrationReferenceProvider: ReferenceProvider = {
  label: m.integration_references_provider_label(),
  Icon: Blocks,
  ChipIcon: IntegrationChipIcon,
  Card: IntegrationCard,
  Block: IntegrationBlockBody,
  BlockTitle: IntegrationBlockTitle,
  typeLabel: (attrs) => integrationKindLabel(attrs.identifier),
  detailLabel: integrationDetailLabel,
  detailIdentity: (details) => {
    const integration = integrationDetailsOf(details);

    return {
      identifier: integration?.identifier ?? "",
      url: integration?.url,
      title: integration ? webReferenceDisplayUrl(integration.url) : "",
    };
  },
  chip: ({ attrs, details }) => {
    const integration = integrationDetailsOf(details);

    return {
      text: externalReferenceLabel(attrs),
      pill:
        integration && integration.access !== "granted"
          ? WITHHELD_CHIP_LABELS[integration.access]()
          : undefined,
    };
  },
  settingsCopy: {
    connectAction: m.integration_references_settings_connect_action(),
    connectPurpose: m.integration_references_settings_connect_purpose(),
    adminRequired: m.integration_references_settings_admin_required(),
    rateLimited: m.integration_references_rate_limited(),
  },
  cardCopy: (attrs) => {
    const noun = integrationKindLabel(attrs.identifier);

    return {
      objectName: sentenceCase(noun),
      inaccessible: m.integration_references_inaccessible({ noun }),
      removed: m.integration_references_removed({ noun }),
      removedSettings: false,
    };
  },
};
