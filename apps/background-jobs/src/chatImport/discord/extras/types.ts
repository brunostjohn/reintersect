import type { openArchiveMediaPart } from "#chatImport/discord/files/archiveMedia";

export type ArchiveOpener = (partId: string) => ReturnType<typeof openArchiveMediaPart>;
