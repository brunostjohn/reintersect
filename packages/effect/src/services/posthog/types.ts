export interface IdentifyMessage {
  distinctId: string;
  properties?: Record<string, unknown>;
  propertiesOnce?: Record<string, unknown>;
}

export interface GroupIdentifyMessage {
  groupType: string;
  groupKey: string;
  properties?: Record<string, unknown>;
}
