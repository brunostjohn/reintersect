import type { FragmentMessage } from "$lib/components/after/bento/content";

export type CodeTone = "plain" | "keyword" | "tag" | "string";

export type CodePart = readonly [tone: CodeTone, text: string];

export interface CodeLine {
  id: string;
  indent: number;
  parts: readonly CodePart[];
}

export interface TaskStatus {
  state: "running" | "success";
  label: string;
  action: string;
}

export const CODE_FILE = "taskBlock.tsx";

export const ACTION_LINE = "button-action";

export const CODE: readonly CodeLine[] = [
  {
    id: "define",
    indent: 0,
    parts: [
      ["keyword", "export const "],
      ["plain", "TaskBlock = "],
      ["tag", "defineBlock"],
      ["plain", "({"],
    ],
  },
  {
    id: "type",
    indent: 1,
    parts: [
      ["plain", "type: "],
      ["string", '"task"'],
      ["plain", ","],
    ],
  },
  { id: "props", indent: 1, parts: [["plain", "props: TaskProps,"]] },
  { id: "state", indent: 1, parts: [["plain", "state: TaskState,"]] },
  {
    id: "initial",
    indent: 1,
    parts: [
      ["plain", "initialState: { status: "],
      ["string", '"todo"'],
      ["plain", " },"],
    ],
  },
  { id: "actions", indent: 1, parts: [["plain", "actions: { move: moveTask },"]] },
  {
    id: "render",
    indent: 0,
    parts: [
      ["plain", "})."],
      ["tag", "render"],
      ["plain", "((props, { actions, state }) "],
      ["keyword", "=>"],
      ["plain", " ("],
    ],
  },
  {
    id: "block",
    indent: 1,
    parts: [
      ["tag", "<Block"],
      ["plain", " summary={props.title}"],
      ["tag", ">"],
    ],
  },
  {
    id: "header",
    indent: 2,
    parts: [
      ["tag", "<Header"],
      ["plain", " trailing={"],
      ["tag", "<Status"],
      ["plain", " {...STATUS[state.status]} "],
      ["tag", "/>"],
      ["plain", "}"],
      ["tag", ">"],
    ],
  },
  { id: "title", indent: 3, parts: [["plain", "{props.title}"]] },
  { id: "header-close", indent: 2, parts: [["tag", "</Header>"]] },
  { id: "facts", indent: 2, parts: [["tag", "<Facts>"]] },
  {
    id: "project",
    indent: 3,
    parts: [
      ["tag", "<Fact"],
      ["plain", " label="],
      ["string", '"Project"'],
      ["tag", ">"],
      ["plain", "{props.project}"],
      ["tag", "</Fact>"],
    ],
  },
  {
    id: "assignee",
    indent: 3,
    parts: [
      ["tag", "<Fact"],
      ["plain", " label="],
      ["string", '"Assignee"'],
      ["tag", ">"],
      ["plain", "{props.assignee}"],
      ["tag", "</Fact>"],
    ],
  },
  { id: "facts-close", indent: 2, parts: [["tag", "</Facts>"]] },
  { id: "actions-open", indent: 2, parts: [["tag", "<Actions>"]] },
  { id: "button", indent: 3, parts: [["tag", "<Button"]] },
  { id: "button-label", indent: 4, parts: [["plain", "label={NEXT[state.status].label}"]] },
  {
    id: ACTION_LINE,
    indent: 4,
    parts: [["plain", "action={actions.move.with({ id: props.id })}"]],
  },
  { id: "button-close", indent: 3, parts: [["tag", "/>"]] },
  { id: "actions-close", indent: 2, parts: [["tag", "</Actions>"]] },
  { id: "block-close", indent: 1, parts: [["tag", "</Block>"]] },
  { id: "end", indent: 0, parts: [["plain", "));"]] },
];

export const TASK = {
  title: "Write the tour tip",
  facts: [
    { id: "project", label: "Project", value: "Onboarding" },
    { id: "assignee", label: "Assignee", value: "Leo Park" },
  ],
  before: { state: "running", label: "In progress", action: "Mark done" },
  after: { state: "success", label: "Done", action: "Reopen" },
  attribution: "via Tasks",
} as const satisfies {
  title: string;
  facts: readonly { id: string; label: string; value: string }[];
  before: TaskStatus;
  after: TaskStatus;
  attribution: string;
};

export const TASK_MESSAGE: FragmentMessage = {
  id: "d-tour-tip",
  time: "4:12 PM",
  text: "tracking the tour tip here so it doesn't slip",
  conversation: "checklist",
  phase: "doing",
};
