const OPENING_DRAW_DISTANCE = 250;

const SETTLED_DRAW_DISTANCE = 500;

export const TRANSCRIPT_FOLLOW_THRESHOLD = 0.5;

export const TRANSCRIPT_MVCP = { data: true, size: true };

const TRANSCRIPT_FOLLOW_ON = {
  dataChange: true,
  itemLayout: true,
  layout: true,
  footerLayout: true,
};

const TRANSCRIPT_FOLLOW_ANIMATED = { animated: true, on: TRANSCRIPT_FOLLOW_ON };

const TRANSCRIPT_FOLLOW_INSTANT = { animated: false, on: TRANSCRIPT_FOLLOW_ON };

export const transcriptDrawDistance = (settled: boolean) =>
  settled ? SETTLED_DRAW_DISTANCE : OPENING_DRAW_DISTANCE;

interface TranscriptFollowOptions {
  readonly following: boolean;
  readonly generating: boolean;
  readonly reduceMotion: boolean;
}

export const transcriptFollow = ({
  following,
  generating,
  reduceMotion,
}: TranscriptFollowOptions) => {
  if (!following) return false;

  return generating || reduceMotion ? TRANSCRIPT_FOLLOW_INSTANT : TRANSCRIPT_FOLLOW_ANIMATED;
};
