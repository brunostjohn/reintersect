import {
  ReintersectAppBlockCreatedDataSchema,
  ReintersectAppBlockRemovedDataSchema,
  ReintersectAppCallRecapReadyDataSchema,
  ReintersectAppConversationAgreedDataSchema,
  ReintersectAppConversationUpdatedDataSchema,
  ReintersectAppDecisionDataSchema,
  ReintersectAppInstalledDataSchema,
  ReintersectAppMentionedDataSchema,
  ReintersectAppMessageFiledDataSchema,
  ReintersectAppPostCreatedDataSchema,
  ReintersectAppReconsentRequiredDataSchema,
  ReintersectAppReferenceOccurrenceDataSchema,
  ReintersectAppReplyCreatedDataSchema,
  ReintersectAppUninstalledDataSchema,
} from "@reintersect/api/apps";
import { Schema } from "effect";

const lifecycleEvent = <const Type extends string, Data extends Schema.Schema.AnyNoContext>(
  type: Type,
  data: Data,
) => Schema.Struct({ type: Schema.Literal(type), data });

export const AppLifecycleEventSchema = Schema.Union(
  lifecycleEvent("app.installed", ReintersectAppInstalledDataSchema),
  lifecycleEvent("app.uninstalled", ReintersectAppUninstalledDataSchema),
  lifecycleEvent("app.reconsentRequired", ReintersectAppReconsentRequiredDataSchema),
  lifecycleEvent("block.created", ReintersectAppBlockCreatedDataSchema),
  lifecycleEvent("block.removed", ReintersectAppBlockRemovedDataSchema),
  lifecycleEvent("reference.created", ReintersectAppReferenceOccurrenceDataSchema),
  lifecycleEvent("reference.removed", ReintersectAppReferenceOccurrenceDataSchema),
  lifecycleEvent("decision.published", ReintersectAppDecisionDataSchema),
  lifecycleEvent("decision.updated", ReintersectAppDecisionDataSchema),
  lifecycleEvent("call.recapReady", ReintersectAppCallRecapReadyDataSchema),
  lifecycleEvent("post.created", ReintersectAppPostCreatedDataSchema),
  lifecycleEvent("reply.created", ReintersectAppReplyCreatedDataSchema),
  lifecycleEvent("app.mentioned", ReintersectAppMentionedDataSchema),
  lifecycleEvent("message.filed", ReintersectAppMessageFiledDataSchema),
  lifecycleEvent("conversation.updated", ReintersectAppConversationUpdatedDataSchema),
  lifecycleEvent("conversation.agreed", ReintersectAppConversationAgreedDataSchema),
);
export type AppLifecycleEvent = typeof AppLifecycleEventSchema.Type;

export const APP_UNINSTALLED_EVENT = "app.uninstalled" satisfies AppLifecycleEvent["type"];
