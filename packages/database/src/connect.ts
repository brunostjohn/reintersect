export interface ConnectBurstStatePayload {
  readonly anchorId: string;
  readonly memberIds: ReadonlyArray<string>;
  readonly openUntil: string;
  readonly title: string;
  readonly acknowledged: boolean;
  readonly titled?: boolean;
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
  readonly probable?: boolean;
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

export interface ConnectDiscordEventPayload {
  readonly type: "discord_dispatch";
  readonly t: string;
  readonly guild_id: string;
  readonly d: { readonly [field: string]: unknown };
}

export type ConnectChatEventPayload = ConnectSlackEventPayload | ConnectDiscordEventPayload;
