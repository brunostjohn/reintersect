import type { AgentScriptChat } from "./scripts";

interface TranscriptRole {
  role: string;
}

export const scriptRequestTranscript = (
  script: AgentScriptChat,
  messages: readonly TranscriptRole[],
) => {
  const last = messages.at(-1);

  if (last === undefined || last.role !== "user") return null;

  const userCount = messages.filter((message) => message.role === "user").length;
  const scripted = script.get();

  return scripted.slice(0, Math.min(userCount * 2 - 1, scripted.length));
};
