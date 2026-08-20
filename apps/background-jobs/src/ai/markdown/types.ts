export type AgentMdxPlacement = "inline" | "block";

export interface AgentMdxTagMeta<A> {
  readonly name: string;
  readonly parent?: string;
  readonly placement: AgentMdxPlacement;
  readonly selfClosing: boolean;
  readonly description: string;
  readonly example: string;
  readonly whenToUse: string;
  readonly propDescriptions: Readonly<Record<keyof A & string, string>>;
}

export type AnyAgentMdxTagMeta = AgentMdxTagMeta<Record<string, unknown>>;
