export interface AnalyticsInjectableJsonSchema {
  $ref?: unknown;
  additionalProperties?: boolean;
  allOf?: unknown;
  anyOf?: unknown;
  oneOf?: unknown;
  properties?: Record<string, unknown>;
  required?: string[];
  type?: string;
}

export interface ContextInjectableTool {
  inputSchema?: AnalyticsInjectableJsonSchema;
  name?: string;
  [key: string]: unknown;
}
