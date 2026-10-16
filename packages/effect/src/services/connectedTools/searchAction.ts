import type { ConnectorToolHit } from "./catalogIndex";
import { Array, HashSet, Option, pipe, Record, String } from "effect";
import { toolkitWordsOf } from "./searchIntent";

export type ToolAction =
  | "read"
  | "list"
  | "search"
  | "create"
  | "update"
  | "delete"
  | "run"
  | "send";

const ACTION_VERBS: Readonly<Record<ToolAction, ReadonlyArray<string>>> = {
  read: [
    "get",
    "retrieve",
    "fetch",
    "read",
    "view",
    "show",
    "download",
    "export",
    "open",
    "inspect",
    "load",
    "see",
    "describe",
  ],
  list: ["list", "enumerate", "browse"],
  search: ["search", "find", "query", "lookup", "look", "filter", "discover"],
  create: [
    "create",
    "add",
    "insert",
    "append",
    "new",
    "make",
    "post",
    "upload",
    "generate",
    "draft",
    "write",
    "register",
    "invite",
    "schedule",
  ],
  update: [
    "update",
    "set",
    "patch",
    "edit",
    "modify",
    "change",
    "rename",
    "move",
    "replace",
    "assign",
    "mark",
    "enable",
    "disable",
    "upsert",
    "configure",
  ],
  delete: [
    "delete",
    "remove",
    "archive",
    "cancel",
    "void",
    "clear",
    "revoke",
    "detach",
    "deactivate",
  ],
  run: ["run", "execute", "invoke", "trigger"],
  send: ["send", "reply", "comment", "share", "notify", "message"],
};

const ACTION_BY_VERB = new Map(
  Array.flatMap(Record.toEntries(ACTION_VERBS), ([action, verbs]) =>
    Array.map(verbs, (verb) => [verb, action] as const),
  ),
);

const LEADING_VERB_WINDOW = 3;

const OBJECT_WORD_LIMIT = 3;

const MCP_TOOL_SEPARATOR = "__";

const OBJECT_SKIP_WORDS = HashSet.fromIterable(
  String.split(
    "a an the its their my our your this that these those some any all one each every specific new existing recent",
    " ",
  ),
);

const OBJECT_BREAK_WORDS = HashSet.fromIterable(
  String.split(
    "for and or by with to in on from across that which who where when after before into via using about over under between within than then while so but if as at of",
    " ",
  ),
);

export const ACTION_MATCH_BOOST = 0.03;

export const OBJECT_WORD_BOOST = 0.015;

const wordsOf = (text: string) =>
  Array.filter(String.split(text.toLowerCase(), /[^a-z0-9]+/), String.isNonEmpty);

const camelWordsOf = (text: string) => wordsOf(text.replaceAll(/([a-z0-9])([A-Z])/g, "$1 $2"));

export const stemWord = (word: string) => {
  if (word.length > 4 && word.endsWith("ies")) return `${word.slice(0, -3)}y`;
  if (word.length > 3 && word.endsWith("es") && "sxz".includes(word.at(-3) ?? "")) {
    return word.slice(0, -2);
  }
  if (word.length > 3 && word.endsWith("s") && !word.endsWith("ss")) return word.slice(0, -1);

  return word;
};

const leadingVerb = (words: ReadonlyArray<string>) =>
  Array.findFirstIndex(Array.take(words, LEADING_VERB_WINDOW), (word) => ACTION_BY_VERB.has(word));

export const queryActionOf = (useCase: string) => {
  const words = wordsOf(useCase);

  return pipe(
    leadingVerb(words),
    Option.flatMap((index) => Option.fromNullable(ACTION_BY_VERB.get(words[index] ?? ""))),
  );
};

type ActionHit = Pick<ConnectorToolHit, "slug" | "source" | "toolkit" | "toolkitName">;

export const toolActionWords = ({ slug, source, toolkit }: ActionHit) => {
  const prefix = `${toolkit.toUpperCase()}_`;
  const separator = slug.indexOf(MCP_TOOL_SEPARATOR);

  if (source === "composio" && slug.startsWith(prefix))
    return camelWordsOf(slug.slice(prefix.length));
  if (source === "mcp" && separator >= 0) {
    return camelWordsOf(slug.slice(separator + MCP_TOOL_SEPARATOR.length));
  }

  return camelWordsOf(slug);
};

export const toolActionOf = (hit: ActionHit) =>
  pipe(
    Array.head(toolActionWords(hit)),
    Option.flatMap((verb) => Option.fromNullable(ACTION_BY_VERB.get(verb))),
  );

const toolkitStemsOf = (hit: ActionHit) => {
  const words = toolkitWordsOf(hit.toolkit, Option.some(hit.toolkitName));

  return HashSet.fromIterable([...words, ...Array.map(words, stemWord)]);
};

interface ObjectWordsOptions {
  readonly useCase: string;
  readonly excluded: HashSet.HashSet<string>;
}

export const queryObjectWords = ({ useCase, excluded }: ObjectWordsOptions) => {
  const words = wordsOf(useCase);
  const isBreak = (word: string) => HashSet.has(OBJECT_BREAK_WORDS, word);

  return pipe(
    leadingVerb(words),
    Option.match({
      onNone: () => Array.empty<string>(),
      onSome: (index) => Array.drop(words, index + 1),
    }),
    Array.filter(
      (word) =>
        !(
          HashSet.has(OBJECT_SKIP_WORDS, word) ||
          HashSet.has(excluded, word) ||
          HashSet.has(excluded, stemWord(word))
        ),
    ),
    Array.dropWhile(isBreak),
    Array.takeWhile((word) => !isBreak(word)),
    Array.take(OBJECT_WORD_LIMIT),
    Array.map(stemWord),
    HashSet.fromIterable,
  );
};

export interface ActionBoostOptions {
  readonly useCase: string;
  readonly hit: ActionHit;
}

export const actionBoostOf = ({ useCase, hit }: ActionBoostOptions) => {
  const excluded = toolkitStemsOf(hit);
  const actionMatches = Option.exists(
    Option.all([queryActionOf(useCase), toolActionOf(hit)]),
    ([wanted, offered]) => wanted === offered,
  );
  const toolObjects = pipe(
    toolActionWords(hit),
    Array.drop(1),
    Array.map(stemWord),
    Array.filter((word) => !HashSet.has(excluded, word)),
    HashSet.fromIterable,
  );
  const sharedObjects = HashSet.size(
    HashSet.intersection(queryObjectWords({ useCase, excluded }), toolObjects),
  );

  return (actionMatches ? ACTION_MATCH_BOOST : 0) + sharedObjects * OBJECT_WORD_BOOST;
};
