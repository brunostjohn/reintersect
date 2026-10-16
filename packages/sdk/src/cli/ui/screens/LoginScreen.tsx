/** @jsxImportSource react */
import type { LoginPrompt, SignedIn } from "#cli/ui/types";
import { Spinner } from "@inkjs/ui";
import { Box, Text } from "ink";
import { usePalette } from "#cli/ui/palette";
import { Message } from "./parts";

export type LoginPhase = "waiting" | "approved" | "stopped";

export interface LoginScreenProps {
  readonly prompt: LoginPrompt;
  readonly phase: LoginPhase;
}

export const LoginScreen = ({ prompt, phase }: LoginScreenProps) => {
  const { accent } = usePalette();

  return (
    <Box flexDirection="column" gap={1}>
      <Box borderStyle="round" borderColor={accent} paddingX={2} flexDirection="column">
        <Text dimColor>Your code</Text>
        <Text bold>{prompt.userCode}</Text>
      </Box>
      <Box flexDirection="column">
        <Text>Open this link and check that it shows the same code:</Text>
        <Text color={accent}>{prompt.verificationUri}</Text>
      </Box>
      {phase === "waiting" ? <Spinner label="Waiting for approval in your browser…" /> : null}
      {phase === "approved" ? <Message tone="success" text="Approved in the browser." /> : null}
    </Box>
  );
};

export const SignedInScreen = ({ workspace, email, file }: SignedIn) => (
  <Box flexDirection="column">
    <Message tone="success" text={`Signed in to ${workspace} as ${email}.`} />
    <Text dimColor>Saved your sign-in to {file}</Text>
  </Box>
);
