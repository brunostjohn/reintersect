import type { BlockUiDocument, BlockUiNode, BlockUiPath } from "./types.ts";
import { Array, HashSet, Option, pipe } from "effect";
import { AudienceSlotAttrsSchema, ButtonAttrsSchema, SectionAttrsSchema } from "./attrs";
import { blockUiSentenceName } from "./displayNames.ts";
import { inputIssues } from "./inputRules.ts";
import { labelIssues } from "./labelRules.ts";
import { BLOCK_UI_AUDIENCE_SLOT } from "./names.ts";
import {
  attrsWhen,
  carriesAudience,
  duplicateIssues,
  nestingIssues,
  type RuleVisit,
  ruleIssue,
  ruleVisits,
} from "./structureRules.ts";

const FORM_ONLY_NODES = HashSet.make("uiTextInput", "uiDateTimePicker");

const audienceIssue = (path: BlockUiPath, message: string) => ({
  reason: "invalidAttrs" as const,
  rule: "BlockUiAudienceNesting" as const,
  path: [...path, "attrs", "audience"],
  message,
});

const buttonAttrs = attrsWhen((type) => type === "uiButton", ButtonAttrsSchema);

const isSubmit = (visited: RuleVisit) =>
  Option.exists(buttonAttrs(visited), ({ buttonType }) => buttonType === "submit");

const isInFormZone = ({ ancestors }: RuleVisit) =>
  ancestors.at(-1) === "uiActions" && ancestors.at(-2) === "uiForm";

const holdsOnlySubmit = (zone: BlockUiNode) =>
  Array.match(zone.content ?? [], {
    onEmpty: () => false,
    onNonEmpty: ([first, ...rest]) =>
      Array.isEmptyReadonlyArray(rest) &&
      first.type === "uiButton" &&
      first.attrs?.buttonType === "submit",
  });

const formZoneIssues = ({ node, path }: RuleVisit) => {
  const content = node.content ?? [];

  return pipe(
    Array.last(content),
    Option.filter((zone) => !holdsOnlySubmit(zone)),
    Option.match({
      onNone: () => [],
      onSome: () => [
        ruleIssue({
          rule: "BlockUiFormZone",
          path: [...path, "content", content.length - 1],
          message: "A form ends with one submit button and nothing else",
        }),
      ],
    }),
  );
};

const formIssues = (visited: RuleVisit) => {
  const { node, path, form } = visited;
  const isForm = node.type === "uiForm";

  return [
    ...(isForm && Option.isSome(form)
      ? [ruleIssue({ rule: "BlockUiFormNesting", path, message: "Forms cannot be nested" })]
      : []),
    ...(isForm ? formZoneIssues(visited) : []),
    ...(HashSet.has(FORM_ONLY_NODES, node.type) && Option.isNone(form)
      ? [
          ruleIssue({
            rule: "BlockUiFormOnlyField",
            path,
            message: `${blockUiSentenceName(node.type)} belongs inside a <Form>`,
          }),
        ]
      : []),
    ...(isSubmit(visited) && !isInFormZone(visited)
      ? [
          ruleIssue({
            rule: "BlockUiSubmitPlacement",
            path,
            message: "Submit buttons belong in a form's last row",
          }),
        ]
      : []),
  ];
};

const sectionIssues = (visited: ReadonlyArray<RuleVisit>) => {
  const sections = Array.filterMap(visited, (entry) =>
    Option.map(attrsWhen((type) => type === "uiSection", SectionAttrsSchema)(entry), (attrs) => ({
      attrs,
      path: entry.path,
    })),
  );
  const toggles = Array.filterMap(visited, (entry) =>
    Option.flatMap(buttonAttrs(entry), (attrs) =>
      attrs.buttonType === "toggle"
        ? Option.some({ section: attrs.section, path: entry.path })
        : Option.none(),
    ),
  );
  const handles = Array.filterMap(sections, ({ attrs, path }) =>
    Option.map(Option.fromNullable(attrs.handle), (handle) => ({
      key: handle,
      label: handle,
      path,
    })),
  );

  return [
    ...duplicateIssues({
      keyed: handles,
      rule: "BlockUiDuplicateKey",
      message: (handle) => `Section handle ${handle} is used twice`,
    }),
    ...Array.filterMap(toggles, ({ section, path }) =>
      Array.some(handles, ({ key }) => key === section)
        ? Option.none()
        : Option.some(
            ruleIssue({
              rule: "BlockUiToggleTarget",
              path,
              message: `No section has the handle ${section}`,
            }),
          ),
    ),
    ...Array.filterMap(sections, ({ attrs, path }) =>
      attrs.collapsed === true &&
      attrs.title === undefined &&
      !Array.some(toggles, ({ section }) => section === attrs.handle)
        ? Option.some(
            ruleIssue({
              rule: "BlockUiCollapsedSectionReachable",
              path,
              message: "A collapsed section needs a title or a toggle button",
            }),
          )
        : Option.none(),
    ),
  ];
};

const audienceIssues = ({ node, path, form, insideAudience }: RuleVisit) =>
  carriesAudience(node)
    ? [
        ...(insideAudience
          ? [
              audienceIssue(
                path,
                `${blockUiSentenceName(node.type)} sits inside another audience; audiences can't nest`,
              ),
            ]
          : []),
        ...(Option.isSome(form)
          ? [
              audienceIssue(
                path,
                `${blockUiSentenceName(node.type)} sits inside a <Form>; put the audience on the <Form>`,
              ),
            ]
          : []),
      ]
    : [];

const audienceSlotIssues = (visited: ReadonlyArray<RuleVisit>) =>
  duplicateIssues({
    keyed: Array.filterMap(visited, (entry) =>
      Option.map(
        attrsWhen((type) => type === BLOCK_UI_AUDIENCE_SLOT, AudienceSlotAttrsSchema)(entry),
        ({ slot }) => ({ key: slot, label: slot, path: entry.path }),
      ),
    ),
    rule: "BlockUiDuplicateKey",
    message: (slot) => `Audience slot ${slot} is used twice`,
  });

export const blockUiRuleIssues = (document: BlockUiDocument) => {
  const visited = ruleVisits(document);

  return [
    ...Array.flatMap(visited, nestingIssues),
    ...Array.flatMap(visited, formIssues),
    ...sectionIssues(visited),
    ...Array.flatMap(visited, labelIssues),
    ...inputIssues(visited),
    ...Array.flatMap(visited, audienceIssues),
    ...audienceSlotIssues(visited),
  ];
};
