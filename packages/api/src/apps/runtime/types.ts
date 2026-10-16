export interface ReintersectAppDispatchSignedRequest {
  readonly method: string;
  readonly path: string;
  readonly webhookId: string;
  readonly timestamp: string;
  readonly target: string;
}

export interface ReintersectAppScriptIdentity {
  readonly appId: string;
  readonly number: number;
}
