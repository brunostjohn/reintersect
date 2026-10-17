import type { ExternalReferenceDetails } from "@reintersect/effect/schema";
import type { ExternalReferenceAttrs } from "@reintersect/tiptap/isomorphic";
import { m } from "@reintersect/copy/messages";
import { withoutTypographicDashes } from "@reintersect/effect/schema/singleLineText";
import { externalReferenceLabel } from "@reintersect/tiptap/isomorphic";
import {
  grantedDetailsOf,
  integrationAppIdOf,
  integrationDetailsOf,
  integrationDisplayTitle,
  isLucideIconName,
  WITHHELD_CHIP_LABELS,
} from "@reintersect/tiptap/isomorphic/blockUiView";
import {
  ChipGlyph,
  InlineChip,
  openReference,
  useTiptapContentOptions,
} from "@reintersect/tiptap/react-native";
import { Text } from "@reintersect/ui-react-native";
import { AppMark } from "@/components/blocks/core/AppMark";
import { BLOCK_ICONS } from "@/components/blocks/core/blockIcons";
import { StatusIcon } from "@/components/blocks/core/StatusIcon";
import { useInstalledApps } from "@/components/blocks/core/useInstalledApps";
import { useLiveReference } from "@/components/content/useLiveReference";
import { Icon } from "@/components/native/Icon";

const CHIP_ICON_SIZE = 14;

export const ReferencePill = ({ label }: { label: string }) => (
  <Text className="rounded bg-muted px-1 font-medium text-[11px] text-muted-foreground uppercase leading-4 tracking-wide">
    {label}
  </Text>
);

export interface IntegrationChipIconProps {
  readonly attrs: ExternalReferenceAttrs;
  readonly details: ExternalReferenceDetails | undefined;
  readonly size?: number;
}

export const IntegrationChipIcon = ({
  attrs,
  details,
  size = CHIP_ICON_SIZE,
}: IntegrationChipIconProps) => {
  const { attributionOf } = useInstalledApps();
  const granted = grantedDetailsOf(details);
  const icon = granted?.icon;

  if (granted?.status) return <StatusIcon state={granted.status.state} size={size} />;
  if (icon && isLucideIconName(icon)) {
    return <Icon icon={BLOCK_ICONS[icon]} size={size} tone="secondary" />;
  }

  const attribution = attributionOf(integrationAppIdOf(attrs.identifier));

  return (
    <AppMark
      src={attribution?.iconUrl}
      imageTransformedAt={attribution?.iconTransformedAt}
      size="chip"
    />
  );
};

export const IntegrationReferenceGlyph = ({
  attrs,
  size,
}: {
  attrs: ExternalReferenceAttrs;
  size: number;
}) => {
  const { details } = useLiveReference(attrs);

  return <IntegrationChipIcon attrs={attrs} details={details} size={size} />;
};

const pillOf = (removed: boolean, details: ExternalReferenceDetails | undefined) => {
  const integration = integrationDetailsOf(details);

  if (removed) return m.editor_references_chip_removed();
  if (integration && integration.access !== "granted") {
    return WITHHELD_CHIP_LABELS[integration.access]();
  }

  return undefined;
};

export const IntegrationReferenceChip = ({ attrs }: { attrs: ExternalReferenceAttrs }) => {
  const { onOpenLink } = useTiptapContentOptions();
  const { details, removed } = useLiveReference(attrs);
  const granted = grantedDetailsOf(details);
  const pill = pillOf(removed, details);

  return (
    <InlineChip
      label={withoutTypographicDashes(
        granted ? integrationDisplayTitle(granted) : externalReferenceLabel(attrs),
      )}
      labelClassName={removed ? "text-muted-foreground line-through" : undefined}
      leading={
        <ChipGlyph className="size-4">
          <IntegrationChipIcon attrs={attrs} details={details} />
        </ChipGlyph>
      }
      trailing={pill ? <ReferencePill label={pill} /> : null}
      onPress={() => openReference(attrs.url, onOpenLink)}
    />
  );
};
