import { Schema } from "effect";
import { BrowserElement, BrowserRef } from "./browserSchemas";

const TargetParameters = { ref: BrowserRef, element: BrowserElement };

export const BrowserClickParameters = {
  ...TargetParameters,
  button: Schema.optional(
    Schema.Literal("left", "right", "middle").pipe(
      Schema.annotations({ description: "Mouse button. Defaults to left." }),
    ),
  ),
  doubleClick: Schema.optional(
    Schema.Boolean.pipe(Schema.annotations({ description: "Double-click instead of one click." })),
  ),
  modifiers: Schema.optional(
    Schema.Array(
      Schema.Literal("Alt", "Control", "ControlOrMeta", "Meta", "Shift").pipe(
        Schema.annotations({ description: "Modifier key held during the click." }),
      ),
    ).pipe(
      Schema.maxItems(5),
      Schema.annotations({ description: "Modifier keys held during the click." }),
    ),
  ),
};

export const BrowserTypeParameters = {
  ...TargetParameters,
  text: Schema.String.pipe(
    Schema.maxLength(10_000),
    Schema.annotations({ description: "Text written into the field, replacing its value." }),
  ),
  submit: Schema.optional(
    Schema.Boolean.pipe(Schema.annotations({ description: "Press Enter after typing." })),
  ),
  slowly: Schema.optional(
    Schema.Boolean.pipe(
      Schema.annotations({
        description:
          "Type one key at a time so key handlers fire, instead of filling the value at once.",
      }),
    ),
  ),
};

const FormField = Schema.Struct({
  ref: BrowserRef,
  element: BrowserElement,
  type: Schema.Literal("textbox", "checkbox", "radio", "combobox", "slider").pipe(
    Schema.annotations({ description: "Kind of form control the ref points at." }),
  ),
  value: Schema.String.pipe(
    Schema.maxLength(10_000),
    Schema.annotations({
      description:
        'Value to set: text for a textbox or slider, "true" or "false" for a checkbox or radio, the option label for a combobox.',
    }),
  ),
}).annotations({ description: "One form control and the value to set on it." });

export const BrowserFillFormParameters = {
  fields: Schema.Array(FormField).pipe(
    Schema.minItems(1),
    Schema.maxItems(50),
    Schema.annotations({ description: "Form controls to fill in order, at most 50." }),
  ),
};

export const BrowserPressKeyParameters = {
  key: Schema.String.pipe(
    Schema.minLength(1),
    Schema.maxLength(64),
    Schema.annotations({
      description: 'Key or chord sent to the focused element, such as "Enter" or "Control+A".',
    }),
  ),
};

export const BrowserHoverParameters = TargetParameters;

export const BrowserSelectOptionParameters = {
  ...TargetParameters,
  values: Schema.Array(
    Schema.String.pipe(
      Schema.maxLength(1000),
      Schema.annotations({ description: "Option value or label to select." }),
    ),
  ).pipe(
    Schema.minItems(1),
    Schema.maxItems(50),
    Schema.annotations({ description: "Options to select; several only for a multi-select." }),
  ),
};

export const BrowserDragParameters = {
  startRef: BrowserRef.annotations({ description: "Ref of the element to drag." }),
  startElement: BrowserElement.annotations({ description: "Description of the dragged element." }),
  endRef: BrowserRef.annotations({ description: "Ref of the element to drop onto." }),
  endElement: BrowserElement.annotations({ description: "Description of the drop target." }),
};

export const BrowserWaitForParameters = {
  until: Schema.Literal("textVisible", "textGone", "time").pipe(
    Schema.annotations({
      description: "What to wait for: textVisible or textGone need text; time pauses for seconds.",
    }),
  ),
  text: Schema.optional(
    Schema.String.pipe(
      Schema.maxLength(500),
      Schema.annotations({ description: "Text to wait for with textVisible or textGone." }),
    ),
  ),
  seconds: Schema.optional(
    Schema.Int.pipe(
      Schema.between(1, 30),
      Schema.annotations({
        description:
          "Seconds to pause with time, or the longest wait for text, 1 to 30. Defaults to 1 for time and 30 for text.",
      }),
    ),
  ),
};

export const BrowserHandleDialogParameters = {
  accept: Schema.Boolean.pipe(
    Schema.annotations({ description: "Accept the open dialog (true) or dismiss it (false)." }),
  ),
  promptText: Schema.optional(
    Schema.String.pipe(
      Schema.maxLength(10_000),
      Schema.annotations({ description: "Text entered into a prompt dialog before accepting." }),
    ),
  ),
};
