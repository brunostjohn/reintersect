import type { ButtonAttrs } from "@reintersect/tiptap/isomorphic/blockUi";
import type { IntegrationBlockMode } from "@reintersect/tiptap/isomorphic/blockUiView";
import type { NodeRendererProps } from "@reintersect/tiptap/react-native";
import { ButtonAttrsSchema } from "@reintersect/tiptap/isomorphic/blockUi";
import {
  ACTION_BUTTON_TYPES,
  buttonPresentation,
  decodeAttrs,
  STATIC_BUTTON_TYPES,
} from "@reintersect/tiptap/isomorphic/blockUiView";
import { cn } from "@reintersect/ui-react-native";
import { Array, Match, Option } from "effect";
import { useMemo, useState } from "react";
import { Pressable, View } from "react-native";
import { LabelRevealContext, useLabelReveal } from "@/components/blocks/core/BlockLabel";
import {
  useBlockForm,
  useBlockSections,
  useBlockSession,
  useControlGroup,
} from "@/components/blocks/core/context";
import { ControlFootnote, useDispatchFeedback } from "@/components/blocks/core/feedback";
import { useBlockOpenLink } from "@/components/blocks/core/useBlockOpenLink";
import { ButtonFace, blockButtonClass, useCopyFlash } from "./buttonParts";
import { useZonePlacement } from "./placement";
import { confirmBlockAction, copyBlockText } from "./prompts";

interface ButtonGateOptions {
  readonly button: ButtonAttrs;
  readonly mode: IntegrationBlockMode;
  readonly inForm: boolean;
}

const buttonGate = ({ button, mode, inForm }: ButtonGateOptions) => {
  const kind = button.buttonType;

  return {
    visible:
      Array.contains(STATIC_BUTTON_TYPES, kind) ||
      (mode.kind !== "static" && (kind !== "submit" || inForm)),
    reason:
      mode.kind === "cannot-act" && Array.contains(ACTION_BUTTON_TYPES, kind)
        ? mode.reason
        : undefined,
  };
};

export const BlockButton = ({ button }: { button: ButtonAttrs }) => {
  const session = useBlockSession();
  const group = useControlGroup();
  const form = useBlockForm();
  const sections = useBlockSections();
  const placement = useZonePlacement();
  const ownFeedback = useDispatchFeedback();
  const openLink = useBlockOpenLink();
  const { reveal, onLongPress } = useLabelReveal();
  const [busy, setBusy] = useState(false);
  const [flash, setFlash] = useCopyFlash();

  const feedback = group?.feedback ?? ownFeedback;
  const presentation =
    placement?.presentation ?? buttonPresentation({ attrs: button, context: "row" });
  const gate = buttonGate({ button, mode: session.mode, inForm: form !== undefined });
  const working = busy || (button.buttonType === "submit" && form?.submitting === true);
  const expanded = button.buttonType === "toggle" ? sections.isOpen(button.section) : undefined;
  const blocked = gate.reason !== undefined;

  if (!gate.visible) return null;

  const dispatch = async (ref: string) => {
    setBusy(true);
    feedback.clear();
    const outcome = await session.dispatch(ref);
    setBusy(false);
    feedback.report(outcome);
  };

  const activate = () =>
    Match.value(button).pipe(
      Match.discriminatorsExhaustive("buttonType")({
        action: ({ action, confirm, intent, label }) =>
          confirm
            ? confirmBlockAction(
                { confirm, label, destructive: intent === "destructive" },
                () => void dispatch(action.ref),
              )
            : void dispatch(action.ref),
        link: ({ href }) => openLink(href),
        copy: ({ copy }) =>
          void copyBlockText(copy).then((copied) => setFlash(copied ? "copied" : "failed")),
        toggle: ({ section }) => sections.toggle(section),
        submit: () => form?.submit(),
      }),
    );

  return (
    <View
      className={cn(
        "min-w-0 max-w-full",
        placement?.stretch && button.iconOnly !== true ? "self-stretch" : "items-start",
      )}
    >
      <LabelRevealContext value={reveal}>
        <Pressable
          testID={`blockButton-${presentation.role}`}
          accessibilityRole={button.buttonType === "link" ? "link" : "button"}
          accessibilityLabel={button.label}
          accessibilityHint={gate.reason}
          accessibilityState={{ disabled: blocked || working, busy: working, expanded }}
          disabled={blocked || working}
          onPress={activate}
          onLongPress={onLongPress}
          className={blockButtonClass({
            presentation,
            iconOnly: button.iconOnly === true,
            stretch: placement?.stretch === true && button.iconOnly !== true,
            blocked,
          })}
        >
          <ButtonFace
            label={button.label}
            icon={button.icon}
            iconOnly={button.iconOnly === true}
            presentation={presentation}
            working={working}
            flash={flash}
            trailing={button.buttonType === "toggle" ? "toggle" : undefined}
            expanded={expanded}
          />
        </Pressable>
      </LabelRevealContext>
      {!group && button.buttonType === "action" ? (
        <ControlFootnote feedback={feedback} reason={gate.reason} />
      ) : null}
    </View>
  );
};

export const ButtonNode = ({ node }: NodeRendererProps) => {
  const button = useMemo(
    () => Option.getOrUndefined(decodeAttrs(ButtonAttrsSchema, node.attrs)),
    [node.attrs],
  );

  return button ? <BlockButton button={button} /> : null;
};
