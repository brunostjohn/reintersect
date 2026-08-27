import type { UIMessage } from "ai";

export const aggregateMessage = (message: UIMessage): UIMessage["parts"] => {
  const parts: UIMessage["parts"] = [];

  for (const part of message.parts) {
    const previousPart = parts.at(-1);

    if (part.type === "text" && previousPart?.type === "text") {
      parts[parts.length - 1] = {
        ...previousPart,
        text: `${previousPart.text}${part.text}`,
      };
      continue;
    }

    if (part.type === "reasoning" && previousPart?.type === "reasoning") {
      parts[parts.length - 1] = {
        ...previousPart,
        text: `${previousPart.text}${part.text}`,
      };
      continue;
    }

    parts.push(part.type === "text" || part.type === "reasoning" ? { ...part } : part);
  }

  return parts;
};

export const aggregateReasoningMessage = (message: UIMessage): string => {
  const parts: UIMessage["parts"] = [];

  for (const part of message.parts) {
    if (part.type === "reasoning") {
      parts.push(part);
    }
  }

  return parts.map((part) => (part.type === "reasoning" ? part.text : "")).join("\n\n\n\n");
};

export const getMessageText = (message: UIMessage) =>
  aggregateMessage(message)
    .flatMap((part) => (part.type === "text" ? [part.text.trim()] : []))
    .filter((text) => text.length > 0)
    .join("\n\n");
