import type { LucideIcon } from "lucide-react-native";
import type { ExternalReferenceAttrs } from "#isomorphic/externalReference/attrs.ts";
import { m } from "@reintersect/copy/messages";
import { parseGithubReferenceUrl } from "@reintersect/effect/schema/externalReferences";
import { Text } from "@reintersect/ui-react-native";
import { Match } from "effect";
import {
  Book,
  BookOpenText,
  Bot,
  CircleDot,
  FileCode,
  Gavel,
  GitPullRequest,
  Globe,
  Link,
  MessageSquare,
  UserRound,
  Users,
  Video,
  Workflow,
} from "lucide-react-native";
import { Linking } from "react-native";
import { ChipGlyph, InlineChip } from "./chip";
import { useTiptapContentOptions } from "./context";
import { referenceLabel } from "./referenceLabel";
import { ContentIcon } from "./symbol";

const CHIP_ICON_SIZE = 14;

const GITHUB_KIND_ICONS: Record<string, LucideIcon> = {
  repository: Book,
  pull_request: GitPullRequest,
  issue: CircleDot,
  file: FileCode,
  workflow: Workflow,
  run: Workflow,
  job: Workflow,
};

const REINTERSECT_KIND_ICONS: Record<string, LucideIcon> = {
  decision: Gavel,
  agent: Bot,
  call: Video,
  story: BookOpenText,
  person: UserRound,
  circle: Users,
};

const reintersectIcon = ({ identifier }: ExternalReferenceAttrs) =>
  REINTERSECT_KIND_ICONS[identifier.slice(0, identifier.indexOf(":"))] ?? MessageSquare;

const fallbackChipIcon = (attrs: ExternalReferenceAttrs) =>
  Match.value(attrs.provider).pipe(
    Match.when(
      "github",
      () => GITHUB_KIND_ICONS[parseGithubReferenceUrl(attrs.url)?.kind ?? ""] ?? Link,
    ),
    Match.when("web", () => Globe),
    Match.when("reintersect", () => reintersectIcon(attrs)),
    Match.orElse(() => Link),
  );

export const openReference = (url: string, onOpenLink: ((href: string) => void) | undefined) => {
  if (onOpenLink) return onOpenLink(url);
  Linking.openURL(url).catch(() => {});
};

export interface ReferenceGlyphProps {
  attrs: ExternalReferenceAttrs;
  size?: number;
}

export const ReferenceGlyph = ({ attrs, size = CHIP_ICON_SIZE }: ReferenceGlyphProps) => {
  const { renderReferenceIcon } = useTiptapContentOptions();
  const branded = attrs.provider === "github" ? null : renderReferenceIcon?.(attrs, size);

  return branded ?? <ContentIcon icon={fallbackChipIcon(attrs)} size={size} tone="secondary" />;
};

export interface ReferenceChipProps {
  attrs: ExternalReferenceAttrs;
  title?: string;
  removed?: boolean;
}

export const ReferenceChip = ({ attrs, title, removed = false }: ReferenceChipProps) => {
  const { onOpenLink } = useTiptapContentOptions();

  return (
    <InlineChip
      label={title || referenceLabel(attrs)}
      labelClassName={removed ? "text-muted-foreground line-through" : undefined}
      leading={
        <ChipGlyph className="size-4">
          <ReferenceGlyph attrs={attrs} />
        </ChipGlyph>
      }
      trailing={
        removed ? (
          <Text className="rounded bg-muted px-1 font-medium text-[11px] text-muted-foreground uppercase leading-4 tracking-wide">
            {m.editor_references_chip_removed()}
          </Text>
        ) : null
      }
      onPress={() => openReference(attrs.url, onOpenLink)}
    />
  );
};
