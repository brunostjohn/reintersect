import type { ConnectorAuthor } from "#schema/connectorEvents";

export interface ConnectorPersonInput {
  readonly login?: string | null;
  readonly email?: string | null;
  readonly name?: string | null;
  readonly avatarUrl?: string | null;
  readonly avatar_url?: string | null;
}

export const optionalField = <Key extends string, Value>(
  key: Key,
  value: Value | null | undefined,
) => (value === null || value === undefined ? {} : { [key]: value });

export const connectorAuthor = (
  person: ConnectorPersonInput | null | undefined,
): ConnectorAuthor => ({
  ...optionalField("login", person?.login),
  ...optionalField("email", person?.email),
  ...optionalField("name", person?.name),
  ...optionalField("avatarUrl", person?.avatarUrl ?? person?.avatar_url),
});
