export const MCP_AUTHORIZE_PATH = "/mcp/authorize";

export const forcedConsentPrompt = (prompt: unknown) => {
  const tokens = new Set(
    typeof prompt === "string" ? prompt.split(" ").filter((token) => token !== "") : [],
  );

  if (tokens.has("none")) {
    return [...tokens].join(" ");
  }

  tokens.add("consent");

  return [...tokens].join(" ");
};
