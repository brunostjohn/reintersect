import type { ChatScript, ScriptEvent } from "@reintersect/chat-structuring/script";
import { Array, HashSet, Match, Option } from "effect";

const keepEvent =
  (messages: HashSet.HashSet<string>, conversations: HashSet.HashSet<string>, circleId: string) =>
  (event: ScriptEvent) =>
    Match.value(event).pipe(
      Match.discriminatorsExhaustive("kind")({
        message: (message) => HashSet.has(messages, message.id),
        reaction: ({ messageId }) => HashSet.has(messages, messageId),
        edit: ({ messageId }) => HashSet.has(messages, messageId),
        delete: ({ messageId }) => HashSet.has(messages, messageId),
        correction: ({ correction }) =>
          Match.value(correction).pipe(
            Match.discriminatorsExhaustive("action")({
              move: ({ messageId }) => HashSet.has(messages, messageId),
              unfile: ({ messageId }) => HashSet.has(messages, messageId),
              split: ({ messageId }) => HashSet.has(messages, messageId),
              rename: ({ conversation }) => HashSet.has(conversations, conversation),
              status: ({ conversation }) => HashSet.has(conversations, conversation),
              merge: ({ conversation }) => HashSet.has(conversations, conversation),
              confirmAgreed: ({ conversation }) => HashSet.has(conversations, conversation),
              dismissAgreed: ({ conversation }) => HashSet.has(conversations, conversation),
            }),
          ),
        agentRun: ({ conversation }) => HashSet.has(conversations, conversation),
        resource: ({ conversation }) => HashSet.has(conversations, conversation),
        decision: ({ conversation }) => HashSet.has(conversations, conversation),
        call: (call) => call.circleId === circleId,
      }),
    );

export const scriptPart = (script: ChatScript, circleId: string) => {
  const conversations = HashSet.fromIterable(
    Array.map(
      Array.filter(script.conversations, (conversation) => conversation.circleId === circleId),
      ({ key }) => key,
    ),
  );
  const messages = HashSet.fromIterable(
    Array.filterMap(script.events, (event) =>
      event.kind === "message" && event.circleId === circleId
        ? Option.some(event.id)
        : Option.none(),
    ),
  );
  const keep = keepEvent(messages, conversations, circleId);
  const inPart = ({ conversation }: { readonly conversation: string }) =>
    HashSet.has(conversations, conversation);

  return {
    ...script,
    id: `${script.id}.${circleId}`,
    circles: Array.filter(script.circles, ({ id }) => id === circleId),
    conversations: Array.filter(script.conversations, (conversation) =>
      HashSet.has(conversations, conversation.key),
    ),
    events: Array.filter(script.events, keep),
    expectations: {
      status: Array.filter(script.expectations.status, inPart),
      agreed: Array.filter(script.expectations.agreed, inPart),
      proactive: Array.filter(script.expectations.proactive, inPart),
    },
    mistakes: Array.filter(script.mistakes, ({ messageId }) => HashSet.has(messages, messageId)),
  };
};
