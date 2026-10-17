import type {
  BadgeAttrs,
  BlockUiNode,
  IconName,
  Person,
  StatusAttrs,
} from "@reintersect/tiptap/isomorphic/blockUi";
import type { ToneRole } from "@reintersect/tiptap/isomorphic/blockUiView";
import { ATTACHMENT_IMAGE_WIDTHS } from "@reintersect/effect/imageVariants";
import {
  IconAttrsSchema,
  PersonAttrsSchema,
  StatusAttrsSchema,
} from "@reintersect/tiptap/isomorphic/blockUi";
import {
  badgeChipGlyph,
  decodeAttrs,
  STATUS_PRESENTATIONS,
  statusText,
  toneSpoken,
} from "@reintersect/tiptap/isomorphic/blockUiView";
import { useTiptapContentOptions } from "@reintersect/tiptap/react-native";
import { cn } from "@reintersect/ui-react-native";
import { Match, Option, pipe } from "effect";
import { Image } from "expo-image";
import { useState } from "react";
import { StyleSheet, useWindowDimensions, View } from "react-native";
import { AvatarWrapper } from "@/components/AvatarWrapper";
import { BlockChip } from "@/components/blocks/core/BlockChip";
import { BlockIcon } from "@/components/blocks/core/BlockIcon";
import { StatusIcon } from "@/components/blocks/core/StatusIcon";
import { useToneInk } from "@/components/blocks/core/tones";
import { Facehash, facehashInitials } from "@/components/Facehash";
import { imageVariantWidth } from "@/lib/imageSizing";

const NO_GLYPH = { kind: "none" } as const;

const GLYPH_PX = 16;

export const useBlockAssetSource = (assetId: string | undefined, layoutWidth?: number) => {
  const { assetBaseUrl, assetHeaders } = useTiptapContentOptions();
  const { width } = useWindowDimensions();
  const variantWidth = imageVariantWidth({
    layoutWidth: layoutWidth ?? width,
    widths: ATTACHMENT_IMAGE_WIDTHS,
  });

  return assetId === undefined || assetBaseUrl === undefined
    ? undefined
    : {
        uri: `${assetBaseUrl}/asset/image/${encodeURIComponent(assetId)}?w=${variantWidth}&f=webp`,
        headers: assetHeaders,
      };
};

export interface BadgeProps {
  readonly attrs: BadgeAttrs;
}

export const Badge = ({ attrs }: BadgeProps) => {
  const tone = attrs.swatch === undefined ? (attrs.tone ?? "neutral") : "neutral";

  return (
    <BlockChip
      dataType="uiBadge"
      tone={tone}
      label={attrs.label}
      glyph={badgeChipGlyph(attrs)}
      spoken={toneSpoken({ label: attrs.label, role: tone })}
    />
  );
};

export interface StatusProps {
  readonly attrs: StatusAttrs;
}

export const Status = ({ attrs }: StatusProps) => {
  const text = statusText(attrs);

  return (
    <BlockChip
      dataType="uiStatus"
      tone={STATUS_PRESENTATIONS[attrs.state].tone}
      label={text.visible}
      glyph={NO_GLYPH}
      spoken={text.spoken}
      leading={<StatusIcon state={attrs.state} size={12} />}
    />
  );
};

export interface PersonAvatarProps {
  readonly person: Person;
  readonly className: string;
}

export const PersonAvatar = ({ person, className }: PersonAvatarProps) => {
  const source = useBlockAssetSource(person.avatarAssetId, 28);
  const [failed, setFailed] = useState(false);

  if (person.memberId !== undefined) {
    return <AvatarWrapper memberId={person.memberId} className={className} />;
  }

  return (
    <View className={cn("overflow-hidden rounded-full", className)}>
      {source === undefined || failed ? (
        <Facehash id={person.name} initials={facehashInitials(person.name)} />
      ) : (
        <Image
          source={source}
          contentFit="cover"
          onError={() => setFailed(true)}
          style={StyleSheet.absoluteFill}
        />
      )}
    </View>
  );
};

export interface PersonChipProps {
  readonly attrs: Person;
}

export const PersonChip = ({ attrs: person }: PersonChipProps) => {
  const { onPressMention } = useTiptapContentOptions();
  const { memberId, href, name } = person;
  const openProfile =
    memberId !== undefined && onPressMention
      ? () => onPressMention({ id: memberId, itemType: "person", text: name })
      : undefined;

  return (
    <BlockChip
      dataType="uiPerson"
      tone="neutral"
      label={name}
      glyph={NO_GLYPH}
      href={href}
      onPress={openProfile}
      leading={<PersonAvatar person={person} className="size-4" />}
    />
  );
};

interface LeadingGlyphProps {
  readonly atom: BlockUiNode | undefined;
  readonly size?: number;
}

const IconGlyph = ({ atom, size }: { atom: BlockUiNode; size: number }) =>
  Option.match(decodeAttrs(IconAttrsSchema, atom.attrs), {
    onNone: () => null,
    onSome: ({ name, label, tone }) => (
      <ToneIcon name={name} label={label} tone={tone} size={size} />
    ),
  });

interface ToneIconProps {
  readonly name: IconName;
  readonly label: string | undefined;
  readonly tone: ToneRole | undefined;
  readonly size: number;
}

const ToneIcon = ({ name, label, tone, size }: ToneIconProps) => {
  const color = useToneInk(tone ?? "neutral");

  return (
    <View
      accessible={label !== undefined}
      accessibilityRole={label === undefined ? undefined : "image"}
      accessibilityLabel={label}
    >
      <BlockIcon name={name} size={size} color={color} />
    </View>
  );
};

export const LeadingGlyph = ({ atom, size = GLYPH_PX }: LeadingGlyphProps) =>
  pipe(
    Option.fromNullable(atom),
    Option.map((glyph) =>
      Match.value(glyph.type).pipe(
        Match.when("uiIcon", () => <IconGlyph atom={glyph} size={size} />),
        Match.when("uiPerson", () =>
          Option.match(decodeAttrs(PersonAttrsSchema, glyph.attrs), {
            onNone: () => null,
            onSome: (person) => (
              <View accessible accessibilityRole="image" accessibilityLabel={person.name}>
                <PersonAvatar person={person} className="size-5" />
              </View>
            ),
          }),
        ),
        Match.when("uiStatus", () =>
          Option.match(decodeAttrs(StatusAttrsSchema, glyph.attrs), {
            onNone: () => null,
            onSome: (status) => (
              <View
                accessible
                accessibilityRole="image"
                accessibilityLabel={statusText(status).spoken}
              >
                <StatusIcon state={status.state} size={size} />
              </View>
            ),
          }),
        ),
        Match.orElse(() => null),
      ),
    ),
    Option.getOrNull,
  );
