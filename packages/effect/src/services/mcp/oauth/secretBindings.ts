export const connectorClientSecretBinding = (connectorId: string) => ({
  purpose: "mcp-connector-client-secret" as const,
  subject: [connectorId],
});

export const registrationClientSecretBinding = (issuer: string, clientId: string) => ({
  purpose: "mcp-registration-client-secret" as const,
  subject: [issuer, clientId],
});
