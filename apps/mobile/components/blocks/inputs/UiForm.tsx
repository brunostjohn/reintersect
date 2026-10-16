import type { NodeRendererProps } from "@reintersect/tiptap/react-native";
import type { BlockFormHost } from "@/components/blocks/core/types";
import { FormAttrsSchema } from "@reintersect/tiptap/isomorphic/blockUi";
import {
  ANATOMY_SPACE,
  decodeAttrs,
  fieldDefaults,
  formFields,
  missingFields,
} from "@reintersect/tiptap/isomorphic/blockUiView";
import { Array, Option, Record } from "effect";
import { useMemo, useRef, useState } from "react";
import { View } from "react-native";
import { BlockFormContext, useBlockSession, useBlockStore } from "@/components/blocks/core/context";
import { FlowChildren, useFlowEntries } from "@/components/blocks/core/FlowChildren";
import { ControlFootnote, useDispatchFeedback } from "@/components/blocks/core/feedback";
import { ActionScopeContext } from "@/components/blocks/core/primary";

export const UiForm = ({ node, children }: NodeRendererProps) => {
  const form = useMemo(
    () => Option.getOrUndefined(decodeAttrs(FormAttrsSchema, node.attrs)),
    [node],
  );
  const fields = useMemo(() => formFields(node), [node]);
  const flow = useFlowEntries(node);
  const entries = useMemo(
    () =>
      Array.map(flow, (entry) =>
        entry.type === "uiActions" ? { ...entry, space: ANATOMY_SPACE.bodyToFormZone } : entry,
      ),
    [flow],
  );
  const session = useBlockSession();
  const store = useBlockStore();
  const feedback = useDispatchFeedback();
  const [submitting, setSubmitting] = useState(false);
  const inFlight = useRef(false);
  const { mode } = session;

  if (!form || mode.kind === "static") return null;

  const names = Array.map(fields, (field) => field.name);

  const showFieldErrors = (errors: { readonly [name: string]: string }) => {
    store.setErrors(Record.filter(errors, (_, name) => Array.contains(names, name)));
    Option.match(
      Array.head(Record.values(Record.filter(errors, (_, name) => !Array.contains(names, name)))),
      { onNone: () => undefined, onSome: feedback.fail },
    );
  };

  const submit = async () => {
    if (!session.writable || inFlight.current) return;

    const missing = missingFields(fields, (field) => store.valueOr(field.name, field.initial));

    feedback.clear();
    if (!Record.isEmptyRecord(missing)) {
      showFieldErrors(missing);
      return;
    }

    inFlight.current = true;
    setSubmitting(true);
    const outcome = await session.dispatch(form.action.ref, store.collect(fieldDefaults(fields)));
    inFlight.current = false;
    setSubmitting(false);

    if (outcome.status === "failed") {
      feedback.report(outcome);
      return;
    }
    if (outcome.fieldErrors && !Record.isEmptyRecord(outcome.fieldErrors)) {
      feedback.report(outcome);
      showFieldErrors(outcome.fieldErrors);
      return;
    }

    store.reset(names);
    feedback.report(outcome);
  };

  const host: BlockFormHost = { feedback, submitting, submit: () => void submit() };

  return (
    <BlockFormContext value={host}>
      <ActionScopeContext value="form">
        <View accessibilityState={{ busy: submitting }} className="min-w-0">
          <FlowChildren entries={entries}>{children}</FlowChildren>
          <ControlFootnote
            feedback={feedback}
            reason={mode.kind === "cannot-act" ? mode.reason : undefined}
          />
        </View>
      </ActionScopeContext>
    </BlockFormContext>
  );
};
