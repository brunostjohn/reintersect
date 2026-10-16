import type { ExternalReferenceDetails } from "@reintersect/effect/schema";
import type { IntegrationReferenceDetails } from "@reintersect/effect/schema/externalReferences";
import type { ExternalReferenceAttrs } from "@reintersect/tiptap/isomorphic";
import type { LiveReferenceStatus } from "@/components/content/useLiveReference";
import { m } from "@reintersect/copy/messages";
import { externalReferenceLabel } from "@reintersect/tiptap/isomorphic";
import {
  integrationAppIdOf,
  integrationDetailsOf,
  integrationDisplayTitle,
  integrationKindLabel,
} from "@reintersect/tiptap/isomorphic/blockUiView";
import { openReference, useTiptapContentOptions } from "@reintersect/tiptap/react-native";
import { cn, Text } from "@reintersect/ui-react-native";
import { Array } from "effect";
import { Pressable, View } from "react-native";
import { useInstalledApps } from "@/components/blocks/core/useInstalledApps";
import { useLiveReference } from "@/components/content/useLiveReference";
import { IntegrationReferenceBody } from "./IntegrationReferenceBody";
import { IntegrationChipIcon, ReferencePill } from "./IntegrationReferenceChip";

const FRAME_CLASS = "min-w-0 overflow-hidden rounded-xl border border-border/70 bg-background";

const FRAME_STYLE = { borderCurve: "continuous" } as const;

const META_CLASS = "text-[12.5px] text-muted-foreground leading-[18px]";

const sentenceCase = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

const normalizeLabel = (text: string) => text.trim().toLowerCase().replace(/s$/u, "");

const visiblePill = (label: string | undefined, names: ReadonlyArray<string>) =>
  label?.trim() && !Array.contains(Array.map(names, normalizeLabel), normalizeLabel(label))
    ? label.trim()
    : undefined;

const titleOf = (
  attrs: ExternalReferenceAttrs,
  integration: IntegrationReferenceDetails | undefined,
) => {
  if (!integration) return externalReferenceLabel(attrs);
  if (integration.access === "granted") return integrationDisplayTitle(integration);

  return attrs.title || integrationDisplayTitle(integration);
};

interface SourceLineProps {
  readonly attrs: ExternalReferenceAttrs;
  readonly details: ExternalReferenceDetails | undefined;
  readonly source: string;
  readonly kind: string;
  readonly pill?: string;
}

const SourceLine = ({ attrs, details, source, kind, pill }: SourceLineProps) => (
  <View className="mt-1 min-w-0 flex-row items-center gap-1.5">
    <View className="size-4 items-center justify-center">
      <IntegrationChipIcon attrs={attrs} details={details} />
    </View>
    <Text numberOfLines={1} className={cn("min-w-0 shrink", META_CLASS)}>
      {source}
    </Text>
    <Text accessibilityElementsHidden className={META_CLASS}>
      ·
    </Text>
    <Text className={cn("shrink-0", META_CLASS)}>{kind}</Text>
    {pill ? <ReferencePill label={pill} /> : null}
  </View>
);

interface StateNoteProps {
  readonly children: string;
  readonly strong?: boolean;
}

const StateNote = ({ children, strong = false }: StateNoteProps) => (
  <Text
    className={cn(
      "mt-1.5 text-[13px] leading-[18px]",
      strong ? "font-medium text-foreground" : "text-muted-foreground",
    )}
  >
    {children}
  </Text>
);

interface PendingContentProps {
  readonly attrs: ExternalReferenceAttrs;
  readonly status: LiveReferenceStatus;
  readonly source: string;
  readonly noun: string;
}

const PendingContent = ({ attrs, status, source, noun }: PendingContentProps) => {
  if (status === "error") {
    return (
      <StateNote strong>
        {m.editor_references_block_details_failed({ objectName: sentenceCase(noun) })}
      </StateNote>
    );
  }
  if (status === "loading") {
    return (
      <SourceLine attrs={attrs} details={undefined} source={source} kind={sentenceCase(noun)} />
    );
  }

  return (
    <StateNote>
      {m.editor_references_block_placeholder({ typeLabel: noun.toLowerCase() })}
    </StateNote>
  );
};

const RemovedReference = ({ title, noun }: { title: string; noun: string }) => (
  <View className={cn("gap-1 px-4 py-3.5", FRAME_CLASS)} style={FRAME_STYLE}>
    <View className="min-w-0 flex-row items-center gap-2">
      <Text
        numberOfLines={1}
        className="min-w-0 flex-1 font-medium text-[15px] text-muted-foreground leading-5 line-through"
      >
        {title}
      </Text>
      <ReferencePill label={m.editor_references_chip_removed()} />
    </View>
    <Text className="text-[13px] text-muted-foreground leading-[18px]">
      {m.integration_references_removed({ noun })}
    </Text>
  </View>
);

export const IntegrationReferenceBlock = ({ attrs }: { attrs: ExternalReferenceAttrs }) => {
  const { onOpenLink } = useTiptapContentOptions();
  const { attributionOf } = useInstalledApps();
  const { details, resourceState, status } = useLiveReference(attrs);
  const integration = integrationDetailsOf(details);
  const app = attributionOf(integration?.appId ?? integrationAppIdOf(attrs.identifier));
  const noun = integrationKindLabel(attrs.identifier);
  const kind = sentenceCase(noun);
  const source = app?.name ?? m.integration_references_provider_label();
  const title = titleOf(attrs, integration);

  if (status === "removed") return <RemovedReference title={title} noun={noun} />;

  return (
    <Pressable
      accessibilityRole="link"
      onPress={() => openReference(integration?.url ?? attrs.url, onOpenLink)}
      className={cn("px-4 pt-3.5 pb-4 active:bg-muted/40", FRAME_CLASS)}
      style={FRAME_STYLE}
    >
      <Text numberOfLines={2} className="font-medium text-[15px] text-foreground leading-5">
        {title}
      </Text>
      {status === "ready" && integration ? (
        <>
          <SourceLine
            attrs={attrs}
            details={details}
            source={source}
            kind={kind}
            pill={visiblePill(resourceState?.label, [kind, source])}
          />
          <View className="mt-2.5">
            <IntegrationReferenceBody details={integration} attribution={app} />
          </View>
        </>
      ) : (
        <PendingContent attrs={attrs} status={status} source={source} noun={noun} />
      )}
    </Pressable>
  );
};
