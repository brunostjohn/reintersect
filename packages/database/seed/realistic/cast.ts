import type { ChatScript, ScriptEvent } from "@reintersect/chat-structuring/script";
import type { SeedPerson } from "./people";
import { Array, Match, Option, pipe, Record } from "effect";

export interface Cast {
  readonly [personId: string]: SeedPerson;
}

const escapePattern = (text: string) => text.replaceAll(/[.*+?^${}()|[\]\\]/g, "\\$&");

export const nameRewriter = (renames: { readonly [name: string]: string }) => {
  const names = Array.filter(Record.keys(renames), (name) => renames[name] !== name);

  if (!Array.isNonEmptyReadonlyArray(names)) return (text: string) => text;

  const pattern = new RegExp(
    `(?<![\\p{L}\\p{N}_])(${Array.join(Array.map(names, escapePattern), "|")})(?![\\p{L}\\p{N}_])`,
    "gu",
  );

  return (text: string) => text.replaceAll(pattern, (name) => renames[name] ?? name);
};

const renamesFor = (script: ChatScript, cast: Cast) =>
  Record.fromEntries(
    Array.filterMap(script.people, ({ id, name }) =>
      Option.map(Option.fromNullable(cast[id]), ({ firstName }) => [name, firstName] as const),
    ),
  );

const castEvent =
  (rewrite: (text: string) => string) =>
  (event: ScriptEvent): ScriptEvent =>
    Match.value(event).pipe(
      Match.discriminatorsExhaustive("kind")({
        message: (message) => ({ ...message, text: rewrite(message.text) }),
        reaction: (reaction) => reaction,
        edit: (edit) => ({ ...edit, text: rewrite(edit.text) }),
        delete: (removal) => removal,
        correction: (entry) =>
          entry.correction.action === "rename"
            ? {
                ...entry,
                correction: { ...entry.correction, title: rewrite(entry.correction.title) },
              }
            : entry,
        agentRun: (run) => ({ ...run, title: rewrite(run.title) }),
        resource: (resource) => resource,
        decision: (decision) => ({ ...decision, title: rewrite(decision.title) }),
        call: (call) => ({
          ...call,
          topics: Array.map(call.topics, (topic) => ({
            ...topic,
            summary: rewrite(topic.summary),
          })),
        }),
      }),
    );

export const castScript = (script: ChatScript, cast: Cast) => {
  const rewrite = nameRewriter(renamesFor(script, cast));

  return {
    ...script,
    people: Array.map(script.people, (person) =>
      pipe(
        Option.fromNullable(cast[person.id]),
        Option.match({
          onNone: () => person,
          onSome: ({ firstName }) => ({ ...person, name: firstName }),
        }),
      ),
    ),
    conversations: Array.map(script.conversations, (conversation) => ({
      ...conversation,
      title: rewrite(conversation.title),
    })),
    events: Array.map(script.events, castEvent(rewrite)),
    expectations: {
      status: Array.map(script.expectations.status, (entry) => ({
        ...entry,
        why: rewrite(entry.why),
        ...(entry.line === undefined ? {} : { line: rewrite(entry.line) }),
      })),
      agreed: Array.map(script.expectations.agreed, (entry) => ({
        ...entry,
        statement: rewrite(entry.statement),
      })),
      proactive: Array.map(script.expectations.proactive, (entry) => ({
        ...entry,
        why: rewrite(entry.why),
      })),
    },
  };
};
