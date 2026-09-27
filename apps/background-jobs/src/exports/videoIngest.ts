export const VIDEO_INGEST_JOB_OPTIONS = {
  attempts: 5,
  backoff: { type: "exponential", delay: 5000, jitter: 0.2 },
} as const;

export const VIDEO_TRANSCRIPT_JOB_OPTIONS = {
  attempts: 3,
  backoff: { type: "exponential", delay: 30_000, jitter: 0.2 },
} as const;

export const videoIngestDeduplication = (fileUploadId: string) => ({
  id: `ingest-video-to-mux:${fileUploadId}`,
});

export const videoTranscriptDeduplication = (fileUploadId: string, trackId: string) => ({
  id: `video-transcript:${fileUploadId}:${trackId}`,
});
