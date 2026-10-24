export interface RunSteerFixtureMessage {
  readonly author: string;
  readonly text: string;
}

export interface RunSteerFixture {
  readonly id: string;
  readonly run: {
    readonly task: string;
    readonly brief: string;
    readonly startedBy: string;
  };
  readonly conversation: {
    readonly title: string;
    readonly earlier: ReadonlyArray<RunSteerFixtureMessage>;
  };
  readonly message: RunSteerFixtureMessage & { readonly startedTheRun: boolean };
  readonly steers: boolean;
  readonly note: string;
}

export interface RunSteerBalance {
  readonly fixtures: number;
  readonly steers: number;
  readonly fromTeammates: number;
}
