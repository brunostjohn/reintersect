export interface ConnectBurstStatePayload {
  readonly anchorTs: string;
  readonly memberTs: ReadonlyArray<string>;
  readonly openUntil: string;
  readonly title: string;
  readonly acknowledged: boolean;
}

export interface ConnectCallMirrorPerson {
  readonly key: string;
  readonly identity: string | null;
  readonly kind: "local" | "external" | "guest";
  readonly actorId: string | null;
  readonly name: string;
  readonly workspaceName: string | null;
  readonly avatarUrl: string | null;
  readonly present: boolean;
  readonly joined: boolean;
  readonly invited: boolean;
  readonly rsvp: "going" | "maybe" | "declined" | null;
  readonly handle: string | null;
}

export type ConnectCallMirrorPeoplePayload = ReadonlyArray<ConnectCallMirrorPerson>;

export interface ConnectSlackEventPayload {
  readonly type: "event_callback";
  readonly team_id: string;
  readonly api_app_id: string;
  readonly event_id: string;
  readonly event_time: number;
  readonly event: { readonly type: string; readonly [field: string]: unknown };
}
