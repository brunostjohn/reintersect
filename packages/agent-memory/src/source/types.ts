import type {
  MemoryCircleBookmarkSourceSchema,
  MemoryCircleSourceSchema,
  MemoryCustomEmojiSourceSchema,
  MemoryExistingMemorySourceSchema,
  MemoryExtractionIdentitiesSchema,
  MemoryExtractionSourceSchema,
  MemoryMemberDirectorySourceSchema,
  MemoryMessageIdentitySchema,
  MemoryNewMessageSourceSchema,
  MemoryPersonProfileSourceSchema,
  MemoryPersonSourceSchema,
  MemoryPriorMessageSourceSchema,
  MemoryReactionSourceSchema,
  MemoryRepositorySourceSchema,
  MemoryScopeHandleSchema,
  MemorySourceModeSchema,
  MemoryWorkspaceSourceSchema,
} from "./schemas";

export type MemoryScopeHandle = typeof MemoryScopeHandleSchema.Type;
export type MemorySourceMode = typeof MemorySourceModeSchema.Type;
export type MemoryCustomEmojiSource = typeof MemoryCustomEmojiSourceSchema.Type;
export type MemoryWorkspaceSource = typeof MemoryWorkspaceSourceSchema.Type;
export type MemoryPersonSource = typeof MemoryPersonSourceSchema.Type;
export type MemoryPersonProfileSource = typeof MemoryPersonProfileSourceSchema.Type;
export type MemoryMemberDirectorySource = typeof MemoryMemberDirectorySourceSchema.Type;
export type MemoryCircleBookmarkSource = typeof MemoryCircleBookmarkSourceSchema.Type;
export type MemoryCircleSource = typeof MemoryCircleSourceSchema.Type;
export type MemoryRepositorySource = typeof MemoryRepositorySourceSchema.Type;
export type MemoryExistingMemorySource = typeof MemoryExistingMemorySourceSchema.Type;
export type MemoryPriorMessageSource = typeof MemoryPriorMessageSourceSchema.Type;
export type MemoryReactionSource = typeof MemoryReactionSourceSchema.Type;
export type MemoryNewMessageSource = typeof MemoryNewMessageSourceSchema.Type;
export type MemoryMessageIdentity = typeof MemoryMessageIdentitySchema.Type;
export type MemoryExtractionIdentities = typeof MemoryExtractionIdentitiesSchema.Type;
export type MemoryExtractionSource = typeof MemoryExtractionSourceSchema.Type;
export type MemoryModelInput = Omit<MemoryExtractionSource, "identities">;
