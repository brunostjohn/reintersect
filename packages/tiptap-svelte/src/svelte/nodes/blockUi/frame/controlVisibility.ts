import type { BlockUiNode, ButtonAttrs } from "@reintersect/tiptap/isomorphic/blockUi";
import type { IntegrationBlockMode } from "@reintersect/tiptap/isomorphic/blockUiView";
import { ButtonAttrsSchema } from "@reintersect/tiptap/isomorphic/blockUi";
import {
  decodeAttrs,
  menuAsButton,
  STATIC_BUTTON_TYPES,
} from "@reintersect/tiptap/isomorphic/blockUiView";
import { Array, Match, Option } from "effect";

const buttonOf = (control: BlockUiNode) =>
  Match.value(control.type).pipe(
    Match.when("uiButton", () => decodeAttrs(ButtonAttrsSchema, control.attrs)),
    Match.when("uiMenu", () => menuAsButton(control)),
    Match.orElse(() => Option.none<ButtonAttrs>()),
  );

export const controlVisibleIn = (mode: IntegrationBlockMode) => (control: BlockUiNode) =>
  mode.kind !== "static" ||
  Option.exists(buttonOf(control), ({ buttonType }) =>
    Array.contains(STATIC_BUTTON_TYPES, buttonType),
  );
