import type { ScriptCorrectionAction, ScriptEvent } from "./events.ts";
import type { ChatScript } from "./schema.ts";
import { Array, Match } from "effect";
import { SMALLTALK } from "#contract/index";

interface NamespaceOptions {
  readonly script: ChatScript;
  readonly prefix: string;
  readonly circleId: string;
}

const goldIn = (id: (value: string) => string) => (value: string) =>
  value === SMALLTALK ? SMALLTALK : id(value);

const correctionIn = (id: (value: string) => string) => (action: ScriptCorrectionAction) =>
  Match.value(action).pipe(
    Match.discriminatorsExhaustive("action")({
      move: (move) => ({ ...move, messageId: id(move.messageId), to: id(move.to) }),
      unfile: (unfile) => ({ ...unfile, messageId: id(unfile.messageId) }),
      rename: (rename) => ({ ...rename, conversation: id(rename.conversation) }),
      status: (status) => ({ ...status, conversation: id(status.conversation) }),
      merge: (merge) => ({ ...merge, conversation: id(merge.conversation), into: id(merge.into) }),
      split: (split) => ({ ...split, messageId: id(split.messageId), into: id(split.into) }),
      confirmAgreed: (agreed) => ({ ...agreed, conversation: id(agreed.conversation) }),
      dismissAgreed: (agreed) => ({ ...agreed, conversation: id(agreed.conversation) }),
    }),
  );

const eventIn = (id: (value: string) => string, circleId: string) => {
  const correction = correctionIn(id);
  const gold = goldIn(id);

  return (event: ScriptEvent) =>
    Match.value(event).pipe(
      Match.discriminatorsExhaustive("kind")({
        message: (message) => ({
          ...message,
          id: id(message.id),
          circleId,
          gold: gold(message.gold),
          ...(message.replyToId === undefined ? {} : { replyToId: id(message.replyToId) }),
          ...(message.threadRootId === undefined ? {} : { threadRootId: id(message.threadRootId) }),
        }),
        reaction: (reaction) => ({ ...reaction, messageId: id(reaction.messageId) }),
        edit: (edit) => ({ ...edit, messageId: id(edit.messageId) }),
        delete: (removal) => ({ ...removal, messageId: id(removal.messageId) }),
        correction: (entry) => ({ ...entry, correction: correction(entry.correction) }),
        agentRun: (run) => ({ ...run, runId: id(run.runId), conversation: id(run.conversation) }),
        resource: (resource) => ({ ...resource, conversation: id(resource.conversation) }),
        decision: (decision) => ({
          ...decision,
          decisionId: id(decision.decisionId),
          conversation: id(decision.conversation),
        }),
        call: (call) => ({
          ...call,
          callId: id(call.callId),
          circleId,
          topics: Array.map(call.topics, (topic) => ({
            ...topic,
            conversation: id(topic.conversation),
          })),
        }),
      }),
    );
};

export const namespaceScript = ({ script, prefix, circleId }: NamespaceOptions): ChatScript => {
  const id = (value: string) => `${prefix}.${value}`;
  const gold = goldIn(id);

  return {
    ...script,
    conversations: Array.map(script.conversations, (entry) => ({
      ...entry,
      key: id(entry.key),
      circleId,
    })),
    events: Array.map(script.events, eventIn(id, circleId)),
    expectations: {
      status: Array.map(script.expectations.status, (entry) => ({
        ...entry,
        conversation: id(entry.conversation),
      })),
      agreed: Array.map(script.expectations.agreed, (entry) => ({
        ...entry,
        conversation: id(entry.conversation),
        evidenceMessageIds: Array.map(entry.evidenceMessageIds, id),
      })),
      proactive: Array.map(script.expectations.proactive, (entry) => ({
        ...entry,
        conversation: id(entry.conversation),
      })),
    },
    mistakes: Array.map(script.mistakes, (mistake) => ({
      ...mistake,
      messageId: id(mistake.messageId),
      assignedTo: gold(mistake.assignedTo),
    })),
  };
};
