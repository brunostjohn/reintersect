export type CompositionAssertionSeverity = "critical" | "minor" | "prose";

export type CompositionAssertionCode =
  | "missing-required-node"
  | "node-referenced-but-not-expressed"
  | "unsupported-number"
  | "attribution-error"
  | "alternative-duplication"
  | "minutes-style-summary"
  | "schema-or-format";

export interface CompositionAssertion {
  readonly code: CompositionAssertionCode;
  readonly label: string;
  readonly passed: boolean;
  readonly severity: CompositionAssertionSeverity;
}
