import { Schema } from "effect";

const AttioCauseFields = {
  originalError: Schema.optional(Schema.Unknown),
};

export class AttioCreateCause extends Schema.TaggedError<AttioCreateCause>("AttioCreateCause")(
  "AttioCreateCause",
  AttioCauseFields,
) {}

export class AttioObjectsListCause extends Schema.TaggedError<AttioObjectsListCause>(
  "AttioObjectsListCause",
)("AttioObjectsListCause", AttioCauseFields) {}
export class AttioObjectsCreateCause extends Schema.TaggedError<AttioObjectsCreateCause>(
  "AttioObjectsCreateCause",
)("AttioObjectsCreateCause", AttioCauseFields) {}
export class AttioObjectsGetCause extends Schema.TaggedError<AttioObjectsGetCause>(
  "AttioObjectsGetCause",
)("AttioObjectsGetCause", AttioCauseFields) {}
export class AttioObjectsPartialUpdateCause extends Schema.TaggedError<AttioObjectsPartialUpdateCause>(
  "AttioObjectsPartialUpdateCause",
)("AttioObjectsPartialUpdateCause", AttioCauseFields) {}

export class AttioAttributesListCause extends Schema.TaggedError<AttioAttributesListCause>(
  "AttioAttributesListCause",
)("AttioAttributesListCause", AttioCauseFields) {}
export class AttioAttributesCreateCause extends Schema.TaggedError<AttioAttributesCreateCause>(
  "AttioAttributesCreateCause",
)("AttioAttributesCreateCause", AttioCauseFields) {}
export class AttioAttributesGetCause extends Schema.TaggedError<AttioAttributesGetCause>(
  "AttioAttributesGetCause",
)("AttioAttributesGetCause", AttioCauseFields) {}
export class AttioAttributesUpdateCause extends Schema.TaggedError<AttioAttributesUpdateCause>(
  "AttioAttributesUpdateCause",
)("AttioAttributesUpdateCause", AttioCauseFields) {}
export class AttioAttributesListSelectOptionsCause extends Schema.TaggedError<AttioAttributesListSelectOptionsCause>(
  "AttioAttributesListSelectOptionsCause",
)("AttioAttributesListSelectOptionsCause", AttioCauseFields) {}
export class AttioAttributesCreateSelectOptionCause extends Schema.TaggedError<AttioAttributesCreateSelectOptionCause>(
  "AttioAttributesCreateSelectOptionCause",
)("AttioAttributesCreateSelectOptionCause", AttioCauseFields) {}
export class AttioAttributesUpdateOptionCause extends Schema.TaggedError<AttioAttributesUpdateOptionCause>(
  "AttioAttributesUpdateOptionCause",
)("AttioAttributesUpdateOptionCause", AttioCauseFields) {}
export class AttioAttributesListStatusesCause extends Schema.TaggedError<AttioAttributesListStatusesCause>(
  "AttioAttributesListStatusesCause",
)("AttioAttributesListStatusesCause", AttioCauseFields) {}

export class AttioStatusesCreateCause extends Schema.TaggedError<AttioStatusesCreateCause>(
  "AttioStatusesCreateCause",
)("AttioStatusesCreateCause", AttioCauseFields) {}
export class AttioStatusesUpdateCause extends Schema.TaggedError<AttioStatusesUpdateCause>(
  "AttioStatusesUpdateCause",
)("AttioStatusesUpdateCause", AttioCauseFields) {}

export class AttioRecordsQueryCause extends Schema.TaggedError<AttioRecordsQueryCause>(
  "AttioRecordsQueryCause",
)("AttioRecordsQueryCause", AttioCauseFields) {}
export class AttioRecordsCreateCause extends Schema.TaggedError<AttioRecordsCreateCause>(
  "AttioRecordsCreateCause",
)("AttioRecordsCreateCause", AttioCauseFields) {}
export class AttioRecordsAssertCause extends Schema.TaggedError<AttioRecordsAssertCause>(
  "AttioRecordsAssertCause",
)("AttioRecordsAssertCause", AttioCauseFields) {}
export class AttioRecordsGetCause extends Schema.TaggedError<AttioRecordsGetCause>(
  "AttioRecordsGetCause",
)("AttioRecordsGetCause", AttioCauseFields) {}
export class AttioRecordsPartialUpdateCause extends Schema.TaggedError<AttioRecordsPartialUpdateCause>(
  "AttioRecordsPartialUpdateCause",
)("AttioRecordsPartialUpdateCause", AttioCauseFields) {}
export class AttioRecordsUpdateCause extends Schema.TaggedError<AttioRecordsUpdateCause>(
  "AttioRecordsUpdateCause",
)("AttioRecordsUpdateCause", AttioCauseFields) {}
export class AttioRecordsDeleteCause extends Schema.TaggedError<AttioRecordsDeleteCause>(
  "AttioRecordsDeleteCause",
)("AttioRecordsDeleteCause", AttioCauseFields) {}
export class AttioRecordsListAttributeValuesCause extends Schema.TaggedError<AttioRecordsListAttributeValuesCause>(
  "AttioRecordsListAttributeValuesCause",
)("AttioRecordsListAttributeValuesCause", AttioCauseFields) {}
export class AttioRecordsListEntriesCause extends Schema.TaggedError<AttioRecordsListEntriesCause>(
  "AttioRecordsListEntriesCause",
)("AttioRecordsListEntriesCause", AttioCauseFields) {}

export class AttioListsListAllCause extends Schema.TaggedError<AttioListsListAllCause>(
  "AttioListsListAllCause",
)("AttioListsListAllCause", AttioCauseFields) {}
export class AttioListsCreateCause extends Schema.TaggedError<AttioListsCreateCause>(
  "AttioListsCreateCause",
)("AttioListsCreateCause", AttioCauseFields) {}
export class AttioListsGetCause extends Schema.TaggedError<AttioListsGetCause>(
  "AttioListsGetCause",
)("AttioListsGetCause", AttioCauseFields) {}
export class AttioListsUpdateCause extends Schema.TaggedError<AttioListsUpdateCause>(
  "AttioListsUpdateCause",
)("AttioListsUpdateCause", AttioCauseFields) {}

export class AttioEntriesQueryCause extends Schema.TaggedError<AttioEntriesQueryCause>(
  "AttioEntriesQueryCause",
)("AttioEntriesQueryCause", AttioCauseFields) {}
export class AttioEntriesCreateCause extends Schema.TaggedError<AttioEntriesCreateCause>(
  "AttioEntriesCreateCause",
)("AttioEntriesCreateCause", AttioCauseFields) {}
export class AttioEntriesAssertCause extends Schema.TaggedError<AttioEntriesAssertCause>(
  "AttioEntriesAssertCause",
)("AttioEntriesAssertCause", AttioCauseFields) {}
export class AttioEntriesGetEntryCause extends Schema.TaggedError<AttioEntriesGetEntryCause>(
  "AttioEntriesGetEntryCause",
)("AttioEntriesGetEntryCause", AttioCauseFields) {}
export class AttioEntriesUpdateCause extends Schema.TaggedError<AttioEntriesUpdateCause>(
  "AttioEntriesUpdateCause",
)("AttioEntriesUpdateCause", AttioCauseFields) {}
export class AttioEntriesOverwriteCause extends Schema.TaggedError<AttioEntriesOverwriteCause>(
  "AttioEntriesOverwriteCause",
)("AttioEntriesOverwriteCause", AttioCauseFields) {}
export class AttioEntriesDeleteCause extends Schema.TaggedError<AttioEntriesDeleteCause>(
  "AttioEntriesDeleteCause",
)("AttioEntriesDeleteCause", AttioCauseFields) {}
export class AttioEntriesAttributesValuesListCause extends Schema.TaggedError<AttioEntriesAttributesValuesListCause>(
  "AttioEntriesAttributesValuesListCause",
)("AttioEntriesAttributesValuesListCause", AttioCauseFields) {}

export class AttioWorkspaceMembersListCause extends Schema.TaggedError<AttioWorkspaceMembersListCause>(
  "AttioWorkspaceMembersListCause",
)("AttioWorkspaceMembersListCause", AttioCauseFields) {}
export class AttioWorkspaceMembersGetCause extends Schema.TaggedError<AttioWorkspaceMembersGetCause>(
  "AttioWorkspaceMembersGetCause",
)("AttioWorkspaceMembersGetCause", AttioCauseFields) {}

export class AttioNotesListCause extends Schema.TaggedError<AttioNotesListCause>(
  "AttioNotesListCause",
)("AttioNotesListCause", AttioCauseFields) {}
export class AttioNotesCreateCause extends Schema.TaggedError<AttioNotesCreateCause>(
  "AttioNotesCreateCause",
)("AttioNotesCreateCause", AttioCauseFields) {}
export class AttioNotesGetCause extends Schema.TaggedError<AttioNotesGetCause>(
  "AttioNotesGetCause",
)("AttioNotesGetCause", AttioCauseFields) {}
export class AttioNotesDeleteCause extends Schema.TaggedError<AttioNotesDeleteCause>(
  "AttioNotesDeleteCause",
)("AttioNotesDeleteCause", AttioCauseFields) {}

export class AttioTasksListCause extends Schema.TaggedError<AttioTasksListCause>(
  "AttioTasksListCause",
)("AttioTasksListCause", AttioCauseFields) {}
export class AttioTasksCreateCause extends Schema.TaggedError<AttioTasksCreateCause>(
  "AttioTasksCreateCause",
)("AttioTasksCreateCause", AttioCauseFields) {}
export class AttioTasksGetCause extends Schema.TaggedError<AttioTasksGetCause>(
  "AttioTasksGetCause",
)("AttioTasksGetCause", AttioCauseFields) {}
export class AttioTasksUpdateCause extends Schema.TaggedError<AttioTasksUpdateCause>(
  "AttioTasksUpdateCause",
)("AttioTasksUpdateCause", AttioCauseFields) {}
export class AttioTasksDeleteCause extends Schema.TaggedError<AttioTasksDeleteCause>(
  "AttioTasksDeleteCause",
)("AttioTasksDeleteCause", AttioCauseFields) {}

export class AttioThreadsListCause extends Schema.TaggedError<AttioThreadsListCause>(
  "AttioThreadsListCause",
)("AttioThreadsListCause", AttioCauseFields) {}
export class AttioThreadsGetCause extends Schema.TaggedError<AttioThreadsGetCause>(
  "AttioThreadsGetCause",
)("AttioThreadsGetCause", AttioCauseFields) {}

export class AttioCommentsCreateCause extends Schema.TaggedError<AttioCommentsCreateCause>(
  "AttioCommentsCreateCause",
)("AttioCommentsCreateCause", AttioCauseFields) {}
export class AttioCommentsGetCause extends Schema.TaggedError<AttioCommentsGetCause>(
  "AttioCommentsGetCause",
)("AttioCommentsGetCause", AttioCauseFields) {}
export class AttioCommentsDeleteCause extends Schema.TaggedError<AttioCommentsDeleteCause>(
  "AttioCommentsDeleteCause",
)("AttioCommentsDeleteCause", AttioCauseFields) {}

export class AttioWebhooksListCause extends Schema.TaggedError<AttioWebhooksListCause>(
  "AttioWebhooksListCause",
)("AttioWebhooksListCause", AttioCauseFields) {}
export class AttioWebhooksCreateCause extends Schema.TaggedError<AttioWebhooksCreateCause>(
  "AttioWebhooksCreateCause",
)("AttioWebhooksCreateCause", AttioCauseFields) {}
export class AttioWebhooksGetCause extends Schema.TaggedError<AttioWebhooksGetCause>(
  "AttioWebhooksGetCause",
)("AttioWebhooksGetCause", AttioCauseFields) {}
export class AttioWebhooksPartialUpdateCause extends Schema.TaggedError<AttioWebhooksPartialUpdateCause>(
  "AttioWebhooksPartialUpdateCause",
)("AttioWebhooksPartialUpdateCause", AttioCauseFields) {}
export class AttioWebhooksDeleteCause extends Schema.TaggedError<AttioWebhooksDeleteCause>(
  "AttioWebhooksDeleteCause",
)("AttioWebhooksDeleteCause", AttioCauseFields) {}

export class AttioMetaIdentifyCause extends Schema.TaggedError<AttioMetaIdentifyCause>(
  "AttioMetaIdentifyCause",
)("AttioMetaIdentifyCause", AttioCauseFields) {}

export const AttioCause = Schema.Union(
  AttioCreateCause,
  AttioObjectsListCause,
  AttioObjectsCreateCause,
  AttioObjectsGetCause,
  AttioObjectsPartialUpdateCause,
  AttioAttributesListCause,
  AttioAttributesCreateCause,
  AttioAttributesGetCause,
  AttioAttributesUpdateCause,
  AttioAttributesListSelectOptionsCause,
  AttioAttributesCreateSelectOptionCause,
  AttioAttributesUpdateOptionCause,
  AttioAttributesListStatusesCause,
  AttioStatusesCreateCause,
  AttioStatusesUpdateCause,
  AttioRecordsQueryCause,
  AttioRecordsCreateCause,
  AttioRecordsAssertCause,
  AttioRecordsGetCause,
  AttioRecordsPartialUpdateCause,
  AttioRecordsUpdateCause,
  AttioRecordsDeleteCause,
  AttioRecordsListAttributeValuesCause,
  AttioRecordsListEntriesCause,
  AttioListsListAllCause,
  AttioListsCreateCause,
  AttioListsGetCause,
  AttioListsUpdateCause,
  AttioEntriesQueryCause,
  AttioEntriesCreateCause,
  AttioEntriesAssertCause,
  AttioEntriesGetEntryCause,
  AttioEntriesUpdateCause,
  AttioEntriesOverwriteCause,
  AttioEntriesDeleteCause,
  AttioEntriesAttributesValuesListCause,
  AttioWorkspaceMembersListCause,
  AttioWorkspaceMembersGetCause,
  AttioNotesListCause,
  AttioNotesCreateCause,
  AttioNotesGetCause,
  AttioNotesDeleteCause,
  AttioTasksListCause,
  AttioTasksCreateCause,
  AttioTasksGetCause,
  AttioTasksUpdateCause,
  AttioTasksDeleteCause,
  AttioThreadsListCause,
  AttioThreadsGetCause,
  AttioCommentsCreateCause,
  AttioCommentsGetCause,
  AttioCommentsDeleteCause,
  AttioWebhooksListCause,
  AttioWebhooksCreateCause,
  AttioWebhooksGetCause,
  AttioWebhooksPartialUpdateCause,
  AttioWebhooksDeleteCause,
  AttioMetaIdentifyCause,
);
export type AttioCause = Schema.Schema.Type<typeof AttioCause>;

export class AttioError extends Schema.TaggedError<AttioError>("AttioError")("AttioError", {
  message: Schema.String,
  cause: AttioCause,
}) {}
