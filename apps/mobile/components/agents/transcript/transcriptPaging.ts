export interface OlderPaging {
  readonly hasOlder: boolean;
  readonly olderPending: boolean;
}

export const canLoadOlder = ({ hasOlder, olderPending }: OlderPaging) => hasOlder && !olderPending;

export interface EndPaging {
  readonly gapAfterEventId: string | undefined;
  readonly newerPending: boolean;
}

export const transcriptEndProven = ({ gapAfterEventId, newerPending }: EndPaging) =>
  gapAfterEventId === undefined && !newerPending;
