import { clientTool } from "@reintersect/effect/ai/clientTool";
import { ConnectionToolkitSlug, CreateConnectionOutput } from "@reintersect/effect/schema";
import { Schema } from "effect";

export { CreateConnectionOutput };

export const createConnection = clientTool({
  description:
    'Ask the human user to connect a third-party app so you can use its tools. Use this the moment you discover you need an app that CheckConnections reports as missing or not ACTIVE, and before attempting any tool that depends on it — do not paste sign-in links into your reply, and do not ask the user to connect an app in prose. The app renders a consent card showing the app\'s logo, "Reintersect Agent would like to use <App>.", your `purpose` line, and Sign in / Cancel buttons. Signing in opens the app\'s OAuth flow in a new tab. Generation pauses until the user answers, and the result tells you what happened: "connected" (the app is now usable, retry what you were doing), "alreadyConnected" (it was connected all along), "cancelled" (the user declined — continue without that app and say what you cannot do), or "failed" (connecting broke; report the reason and offer to retry). Request one app per call.',
  inputSchema: Schema.Struct({
    toolkitSlug: ConnectionToolkitSlug,
    purpose: Schema.String.pipe(
      Schema.annotations({
        description:
          'A lowercase verb phrase completing the sentence "To …", shown to the user under the title. It must start with a lowercase verb and carry no leading or trailing punctuation — for example "read the issues assigned to you this sprint", "post the summary to your #design channel", or "check which pull requests are waiting on you". Say what you will do with the access, in the user\'s own terms. Do not name the app: the title already does, so repeating it reads badly. Do not restate the user\'s request word for word, and never mention tool names, slugs, scopes, or APIs.',
      }),
    ),
  }),
  outputSchema: CreateConnectionOutput,
});

interface ConnectionPurposeSentenceOptions {
  readonly toolkitName: string;
  readonly purpose: string;
}

export const connectionPurposeSentence = ({
  toolkitName,
  purpose,
}: ConnectionPurposeSentenceOptions) => {
  const clause = purpose.trim().replace(/[.\s]+$/, "");

  if (clause === "") return `To use your ${toolkitName} account.`;

  return `To ${clause.charAt(0).toLowerCase()}${clause.slice(1)}.`;
};
