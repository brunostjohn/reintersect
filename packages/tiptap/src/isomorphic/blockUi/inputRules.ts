import { Array, HashSet, Option, pipe, Schema } from "effect";
import {
  ActionRefAttrSchema,
  ChoiceAttrsSchema,
  ChoiceGroupAttrsSchema,
  InputScopeSchema,
} from "./attrs";
import { blockUiDisplayName } from "./displayNames.ts";
import { attrsWhen, duplicateIssues, type RuleVisit, ruleIssue } from "./structureRules.ts";

const FIELD_NODES = HashSet.make(
  "uiChoiceGroup",
  "uiSelect",
  "uiToggle",
  "uiTextInput",
  "uiDateTimePicker",
);
const SCOPED_FIELD_NODES = HashSet.make("uiChoiceGroup", "uiSelect", "uiToggle");

const InputAttrsSchema = Schema.Struct({ input: Schema.String });
const ScopedInputAttrsSchema = Schema.Struct({
  scope: InputScopeSchema,
  onChange: Schema.optional(ActionRefAttrSchema),
});

const choiceGroupIssues = (entry: RuleVisit) =>
  Option.match(attrsWhen((type) => type === "uiChoiceGroup", ChoiceGroupAttrsSchema)(entry), {
    onNone: () => [],
    onSome: ({ results, value = [] }) => {
      const choices = Array.filterMap(entry.node.content ?? [], (choice, index) =>
        pipe(
          Schema.decodeUnknownOption(ChoiceAttrsSchema)(choice.attrs ?? {}),
          Option.map((attrs) => ({ attrs, path: [...entry.path, "content", index] })),
        ),
      );
      const values = Array.map(choices, ({ attrs }) => attrs.value);

      return [
        ...duplicateIssues({
          keyed: Array.map(choices, ({ attrs, path }) => ({
            key: attrs.value,
            label: attrs.value,
            path,
          })),
          rule: "BlockUiDuplicateKey",
          message: (choice) => `Choice value ${choice} is used twice`,
        }),
        ...Array.filterMap(value, (selected) =>
          Array.contains(values, selected)
            ? Option.none()
            : Option.some(
                ruleIssue({
                  rule: "BlockUiDuplicateKey",
                  path: entry.path,
                  message: `Selected value ${selected} is not a choice`,
                }),
              ),
        ),
        ...Array.filterMap(choices, ({ attrs, path }) =>
          results !== "integration" && attrs.count !== undefined
            ? Option.some(
                ruleIssue({
                  rule: "BlockUiChoiceResults",
                  path,
                  message: "Only integration results carry a count",
                }),
              )
            : Option.none(),
        ),
      ];
    },
  });

const inputNameIssues = (visited: ReadonlyArray<RuleVisit>) =>
  duplicateIssues({
    keyed: Array.filterMap(visited, (entry) =>
      Option.map(
        attrsWhen((type) => HashSet.has(FIELD_NODES, type), InputAttrsSchema)(entry),
        ({ input }) => ({ key: input, label: input, path: entry.path }),
      ),
    ),
    rule: "BlockUiDuplicateKey",
    message: (input) => `Input ${input} is used twice; input names are unique across the block`,
  });

const sharedInputIssues = (entry: RuleVisit) =>
  pipe(
    attrsWhen((type) => HashSet.has(SCOPED_FIELD_NODES, type), ScopedInputAttrsSchema)(entry),
    Option.filter(
      ({ scope, onChange }) =>
        scope === "shared" && onChange === undefined && Option.isNone(entry.form),
    ),
    Option.match({
      onNone: () => [],
      onSome: () => [
        ruleIssue({
          rule: "BlockUiSharedInputChange",
          path: entry.path,
          message: `A shared ${blockUiDisplayName(entry.node.type)} outside a <Form> needs onChange`,
        }),
      ],
    }),
  );

export const inputIssues = (visited: ReadonlyArray<RuleVisit>) => [
  ...Array.flatMap(visited, choiceGroupIssues),
  ...inputNameIssues(visited),
  ...Array.flatMap(visited, sharedInputIssues),
];
