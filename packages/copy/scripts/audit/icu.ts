interface Cursor {
  readonly index: number;
  readonly issues: ReadonlyArray<string>;
}

interface Context {
  readonly depth: number;
  readonly inPlural: boolean;
}

const PLURAL_TYPES: ReadonlySet<string> = new Set(["plural", "selectordinal"]);

const BRANCHING_TYPES: ReadonlySet<string> = new Set([...PLURAL_TYPES, "select"]);

const ARGUMENT_HEADER = /^\s*([^,{}\s]*)\s*(?:,\s*(\w+)\s*)?/;

const SELECTOR = /^\s*(?:offset:\s*\d+\s*)?([^\s{}]+)\s*/;

const BRACE_DEPTH: ReadonlyMap<string, number> = new Map([
  ["{", 1],
  ["}", -1],
]);

const UNBALANCED_OPEN = "unbalanced braces: missing }";

const closingQuote = (text: string, from: number): number => {
  const next = text.indexOf("'", from);

  if (next === -1) return text.length;

  return text[next + 1] === "'" ? closingQuote(text, next + 2) : next + 1;
};

const afterApostrophe = (text: string, index: number, context: Context) => {
  const next = text[index + 1];

  if (next === "'") return index + 2;
  if (next === "{" || next === "}" || next === "|" || (next === "#" && context.inPlural)) {
    return closingQuote(text, index + 1);
  }

  return index + 1;
};

const skipStyle = (text: string, index: number, depth: number): Cursor => {
  if (index >= text.length) return { index, issues: [UNBALANCED_OPEN] };
  if (text[index] === "}" && depth === 0) return { index: index + 1, issues: [] };

  return skipStyle(text, index + 1, depth + (BRACE_DEPTH.get(text[index]) ?? 0));
};

const branches = (text: string, index: number, context: Context): Cursor => {
  const rest = text.slice(index);

  if (rest.trimStart().startsWith("}")) return { index: text.indexOf("}", index) + 1, issues: [] };

  const selector = SELECTOR.exec(rest);

  if (selector === null || rest.trim() === "")
    return { index: text.length, issues: [UNBALANCED_OPEN] };

  const open = index + selector[0].length;
  const exact = selector[1].startsWith("=")
    ? [`exact match ${selector[1]} never fires with numeric inputs`]
    : [];

  if (text[open] !== "{")
    return { index: text.length, issues: [...exact, `malformed branch ${selector[1]}`] };

  const body = message(text, open + 1, { ...context, depth: context.depth + 1 }, []);
  const next = branches(text, body.index, context);

  return { index: next.index, issues: [...exact, ...body.issues, ...next.issues] };
};

const argument = (text: string, index: number, context: Context): Cursor => {
  const header = ARGUMENT_HEADER.exec(text.slice(index));
  const position = index + (header?.[0].length ?? 0);
  const type = header?.[2];

  if (text[position] === "}") return { index: position + 1, issues: [] };
  if (type === undefined || text[position] !== ",") {
    return type === undefined && position >= text.length
      ? { index: position, issues: [UNBALANCED_OPEN] }
      : skipStyle(text, position, 0);
  }

  return BRANCHING_TYPES.has(type)
    ? branches(text, position + 1, {
        ...context,
        inPlural: context.inPlural || PLURAL_TYPES.has(type),
      })
    : skipStyle(text, position + 1, 0);
};

const message = (
  text: string,
  index: number,
  context: Context,
  issues: ReadonlyArray<string>,
): Cursor => {
  if (index >= text.length) {
    return { index, issues: context.depth > 0 ? [...issues, UNBALANCED_OPEN] : issues };
  }

  const char = text[index];

  if (char === "'") return message(text, afterApostrophe(text, index, context), context, issues);
  if (char === "}" && context.depth > 0) return { index: index + 1, issues };
  if (char === "}")
    return message(text, index + 1, context, [...issues, "unbalanced braces: stray }"]);
  if (char === "#" && context.inPlural) {
    return message(text, index + 1, context, [...issues, "# inside a plural branch; use {count}"]);
  }
  if (char !== "{") return message(text, index + 1, context, issues);

  const inner = argument(text, index + 1, context);

  return message(text, inner.index, context, [...issues, ...inner.issues]);
};

export const icuIssues = (text: string) =>
  message(text, 0, { depth: 0, inPlural: false }, []).issues;
