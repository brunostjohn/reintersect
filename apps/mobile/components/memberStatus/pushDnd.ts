const DM_CALL_RING_PATH = /^\/person\/[^/]+\/call\/[^/]+\/?$/;

export type SilencesAlert = (callRing: boolean) => boolean;

export interface DndSilencesPushOptions {
  readonly silencesAlert: SilencesAlert | null;
  readonly inActiveWorkspace: boolean;
  readonly pathname: string | null;
}

export const dndSilencesPush = ({
  silencesAlert,
  inActiveWorkspace,
  pathname,
}: DndSilencesPushOptions) =>
  silencesAlert !== null &&
  inActiveWorkspace &&
  silencesAlert(pathname !== null && DM_CALL_RING_PATH.test(pathname));
