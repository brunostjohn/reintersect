import type { ReactElement } from "react";
import type { SearchGlassShape, SearchGlassStage } from "@/components/tabBar/types";
import type { ThemeScheme } from "@/lib/theme";
import { m } from "@reintersect/copy/messages";
import {
  returnCapsule,
  returnGlyphCentre,
  SEARCH_CANCEL_GLYPH_SIZE,
  SEARCH_CONTENT_IN,
  SEARCH_CONTENT_OUT,
  SEARCH_FIELD_FONT_SIZE,
  SEARCH_FIELD_GLYPH_CENTRE,
  SEARCH_FIELD_GLYPH_DROP,
  SEARCH_FIELD_GLYPH_SIZE,
  SEARCH_FIELD_TEXT_LEFT,
  SEARCH_HAND_MS,
  SEARCH_ICONS_IN_MS,
  SEARCH_RETURN_GLYPH_SIZE,
} from "@/components/tabBar/searchMorphFrames";
import { TAB_BAR_HEIGHT } from "@/lib/tabBar/geometry";

type SwiftUIModule = typeof import("@expo/ui/swift-ui");
type SwiftUIModifiersModule = typeof import("@expo/ui/swift-ui/modifiers");

const LABEL = { dark: "#FFFFFF", light: "#000000" };
const PLACEHOLDER = { dark: "#A9A9AA", light: "#717171" };

export interface SearchGlassSwiftUI {
  readonly ui: SwiftUIModule;
  readonly modifiers: SwiftUIModifiersModule;
}

export interface SearchReturnLead {
  readonly glyph: string | undefined;
  readonly slot: number;
  readonly slotWidth: number;
  readonly capsuleColor: string;
  readonly closing: boolean;
  readonly revealing: boolean;
  readonly handing: boolean;
}

export interface SearchBarReplica {
  readonly row: ReactElement;
  readonly search: ReactElement;
  readonly rowWidth: number;
}

export interface SearchGlassContentProps {
  readonly swiftUI: SearchGlassSwiftUI;
  readonly shape: SearchGlassShape;
  readonly stage: SearchGlassStage;
  readonly motion: number;
  readonly scheme: ThemeScheme;
  readonly fieldText: string;
  readonly lead: SearchReturnLead;
  readonly replica: SearchBarReplica;
}

interface ReplicaLayerProps {
  readonly swiftUI: SearchGlassSwiftUI;
  readonly shown: boolean;
  readonly revealing: boolean;
  readonly width: number;
  readonly children: ReactElement;
}

const ReplicaLayer = ({ swiftUI, shown, revealing, width, children }: ReplicaLayerProps) => {
  const { RNHostView, ZStack } = swiftUI.ui;
  const { Animation, animation, frame, opacity } = swiftUI.modifiers;

  if (!shown) return null;

  return (
    <ZStack
      modifiers={[
        frame({ width, height: TAB_BAR_HEIGHT }),
        opacity(Number(revealing)),
        animation(Animation.linear({ duration: SEARCH_ICONS_IN_MS / 1000 }), revealing),
      ]}
    >
      <RNHostView>{children}</RNHostView>
    </ZStack>
  );
};

type ReturnLeadProps = Pick<
  SearchGlassContentProps,
  "swiftUI" | "stage" | "scheme" | "lead" | "replica"
>;

const ReturnLead = ({ swiftUI, stage, scheme, lead, replica }: ReturnLeadProps) => {
  const { Capsule, Image, ZStack } = swiftUI.ui;
  const { Animation, animation, colorInvert, foregroundStyle, frame, opacity, padding, resizable } =
    swiftUI.modifiers;
  const capsule = returnCapsule({ stage, slot: lead.slot, slotWidth: lead.slotWidth });
  const centre = returnGlyphCentre({ stage, slot: lead.slot, slotWidth: lead.slotWidth });
  const landing = lead.closing && stage === "bar";
  const hand = animation(Animation.linear({ duration: SEARCH_HAND_MS / 1000 }), lead.handing);

  return (
    <ZStack alignment="leading">
      <Capsule
        modifiers={[
          foregroundStyle(lead.capsuleColor),
          opacity(Number(!lead.handing)),
          hand,
          frame({ width: capsule.width, height: capsule.height }),
          opacity(Number(landing && lead.slot >= 0)),
          padding({ leading: capsule.x }),
        ]}
      />
      {lead.glyph ? (
        <Image
          uiImage={lead.glyph}
          modifiers={[
            resizable(),
            opacity(Number(!lead.handing)),
            hand,
            frame({ width: SEARCH_RETURN_GLYPH_SIZE, height: SEARCH_RETURN_GLYPH_SIZE }),
            colorInvert(scheme === "dark"),
            opacity(Number(landing || stage === "unfocused")),
            padding({ leading: centre - SEARCH_RETURN_GLYPH_SIZE / 2 }),
          ]}
        />
      ) : null}
      <ReplicaLayer
        swiftUI={swiftUI}
        shown={landing}
        revealing={lead.revealing}
        width={replica.rowWidth}
      >
        {replica.row}
      </ReplicaLayer>
    </ZStack>
  );
};

export const SearchGlassContent = ({
  swiftUI,
  shape,
  stage,
  motion,
  scheme,
  fieldText,
  lead,
  replica,
}: SearchGlassContentProps) => {
  const { Image, Text, ZStack } = swiftUI.ui;
  const {
    Animation,
    animation,
    font,
    foregroundStyle,
    frame,
    lineLimit,
    offset,
    opacity,
    padding,
  } = swiftUI.modifiers;
  const fieldShown = stage !== "bar";
  const fade = fieldShown
    ? Animation.easeOut({ duration: SEARCH_CONTENT_IN.duration }).delay(SEARCH_CONTENT_IN.delay)
    : Animation.easeOut({ duration: SEARCH_CONTENT_OUT.duration });

  if (shape.id === "lead") {
    return (
      <ReturnLead swiftUI={swiftUI} stage={stage} scheme={scheme} lead={lead} replica={replica} />
    );
  }

  if (shape.id === "cancel") {
    return (
      <Image
        systemName="xmark"
        color={LABEL[scheme]}
        modifiers={[
          font({ size: SEARCH_CANCEL_GLYPH_SIZE, weight: "medium" }),
          frame({ width: shape.width, height: shape.height }),
        ]}
      />
    );
  }

  const landing = lead.closing && stage === "bar";

  return (
    <ZStack alignment="leading">
      <ReplicaLayer
        swiftUI={swiftUI}
        shown={landing}
        revealing={lead.revealing}
        width={TAB_BAR_HEIGHT}
      >
        {replica.search}
      </ReplicaLayer>
      <ZStack
        alignment="leading"
        modifiers={[opacity(Number(fieldShown)), animation(fade, motion)]}
      >
        <Image
          systemName="magnifyingglass"
          color={LABEL[scheme]}
          modifiers={[
            font({ size: SEARCH_FIELD_GLYPH_SIZE, weight: "medium" }),
            frame({ width: SEARCH_FIELD_GLYPH_CENTRE * 2 }),
            offset({ y: SEARCH_FIELD_GLYPH_DROP }),
          ]}
        />
        <Text
          modifiers={[
            font({ size: SEARCH_FIELD_FONT_SIZE, weight: "medium" }),
            foregroundStyle(fieldText ? LABEL[scheme] : PLACEHOLDER[scheme]),
            lineLimit(1),
            padding({ leading: SEARCH_FIELD_TEXT_LEFT }),
          ]}
        >
          {fieldText || m.common_actions_search()}
        </Text>
      </ZStack>
    </ZStack>
  );
};
