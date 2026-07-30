import type { DeleteV2CommentsCommentIdRequest } from "attio-js/models/operations/deletev2commentscommentid";
import type { DeleteV2ListsListEntriesEntryIdRequest } from "attio-js/models/operations/deletev2listslistentriesentryid";
import type { DeleteV2NotesNoteIdRequest } from "attio-js/models/operations/deletev2notesnoteid";
import type { DeleteV2ObjectsObjectRecordsRecordIdRequest } from "attio-js/models/operations/deletev2objectsobjectrecordsrecordid";
import type { DeleteV2TasksTaskIdRequest } from "attio-js/models/operations/deletev2taskstaskid";
import type { DeleteV2WebhooksWebhookIdRequest } from "attio-js/models/operations/deletev2webhookswebhookid";
import type { GetV2CommentsCommentIdRequest } from "attio-js/models/operations/getv2commentscommentid";
import type { GetV2ListsListRequest } from "attio-js/models/operations/getv2listslist";
import type { GetV2ListsListEntriesEntryIdRequest } from "attio-js/models/operations/getv2listslistentriesentryid";
import type { GetV2ListsListEntriesEntryIdAttributesAttributeValuesRequest } from "attio-js/models/operations/getv2listslistentriesentryidattributesattributevalues";
import type { GetV2NotesRequest } from "attio-js/models/operations/getv2notes";
import type { GetV2NotesNoteIdRequest } from "attio-js/models/operations/getv2notesnoteid";
import type { GetV2ObjectsObjectRequest } from "attio-js/models/operations/getv2objectsobject";
import type { GetV2ObjectsObjectRecordsRecordIdRequest } from "attio-js/models/operations/getv2objectsobjectrecordsrecordid";
import type { GetV2ObjectsObjectRecordsRecordIdAttributesAttributeValuesRequest } from "attio-js/models/operations/getv2objectsobjectrecordsrecordidattributesattributevalues";
import type { GetV2ObjectsObjectRecordsRecordIdEntriesRequest } from "attio-js/models/operations/getv2objectsobjectrecordsrecordidentries";
import type { GetV2TargetIdentifierAttributesRequest } from "attio-js/models/operations/getv2targetidentifierattributes";
import type { GetV2TargetIdentifierAttributesAttributeRequest } from "attio-js/models/operations/getv2targetidentifierattributesattribute";
import type { GetV2TargetIdentifierAttributesAttributeOptionsRequest } from "attio-js/models/operations/getv2targetidentifierattributesattributeoptions";
import type { GetV2TargetIdentifierAttributesAttributeStatusesRequest } from "attio-js/models/operations/getv2targetidentifierattributesattributestatuses";
import type { GetV2TasksRequest } from "attio-js/models/operations/getv2tasks";
import type { GetV2TasksTaskIdRequest } from "attio-js/models/operations/getv2taskstaskid";
import type { GetV2ThreadsRequest } from "attio-js/models/operations/getv2threads";
import type { GetV2ThreadsThreadIdRequest } from "attio-js/models/operations/getv2threadsthreadid";
import type { GetV2WebhooksRequest } from "attio-js/models/operations/getv2webhooks";
import type { GetV2WebhooksWebhookIdRequest } from "attio-js/models/operations/getv2webhookswebhookid";
import type { GetV2WorkspaceMembersWorkspaceMemberIdRequest } from "attio-js/models/operations/getv2workspacemembersworkspacememberid";
import type { PatchV2ListsListRequest } from "attio-js/models/operations/patchv2listslist";
import type { PatchV2ListsListEntriesEntryIdRequest } from "attio-js/models/operations/patchv2listslistentriesentryid";
import type { PatchV2ObjectsObjectRequest } from "attio-js/models/operations/patchv2objectsobject";
import type { PatchV2ObjectsObjectRecordsRecordIdRequest } from "attio-js/models/operations/patchv2objectsobjectrecordsrecordid";
import type { PatchV2TargetIdentifierAttributesAttributeRequest } from "attio-js/models/operations/patchv2targetidentifierattributesattribute";
import type { PatchV2TargetIdentifierAttributesAttributeOptionsOptionRequest } from "attio-js/models/operations/patchv2targetidentifierattributesattributeoptionsoption";
import type { PatchV2TargetIdentifierAttributesAttributeStatusesStatusRequest } from "attio-js/models/operations/patchv2targetidentifierattributesattributestatusesstatus";
import type { PatchV2TasksTaskIdRequest } from "attio-js/models/operations/patchv2taskstaskid";
import type { PatchV2WebhooksWebhookIdRequest } from "attio-js/models/operations/patchv2webhookswebhookid";
import type { PostV2CommentsRequest } from "attio-js/models/operations/postv2comments";
import type { PostV2ListsRequest } from "attio-js/models/operations/postv2lists";
import type { PostV2ListsListEntriesRequest } from "attio-js/models/operations/postv2listslistentries";
import type { PostV2ListsListEntriesQueryRequest } from "attio-js/models/operations/postv2listslistentriesquery";
import type { PostV2NotesRequest } from "attio-js/models/operations/postv2notes";
import type { PostV2ObjectsRequest } from "attio-js/models/operations/postv2objects";
import type { PostV2ObjectsObjectRecordsRequest } from "attio-js/models/operations/postv2objectsobjectrecords";
import type { PostV2ObjectsObjectRecordsQueryRequest } from "attio-js/models/operations/postv2objectsobjectrecordsquery";
import type { PostV2TargetIdentifierAttributesRequest } from "attio-js/models/operations/postv2targetidentifierattributes";
import type { PostV2TargetIdentifierAttributesAttributeOptionsRequest } from "attio-js/models/operations/postv2targetidentifierattributesattributeoptions";
import type { PostV2TargetIdentifierAttributesAttributeStatusesRequest } from "attio-js/models/operations/postv2targetidentifierattributesattributestatuses";
import type { PostV2TasksRequest } from "attio-js/models/operations/postv2tasks";
import type { PostV2WebhooksRequest } from "attio-js/models/operations/postv2webhooks";
import type { PutV2ListsListEntriesRequest } from "attio-js/models/operations/putv2listslistentries";
import type { PutV2ListsListEntriesEntryIdRequest } from "attio-js/models/operations/putv2listslistentriesentryid";
import type { PutV2ObjectsObjectRecordsRequest } from "attio-js/models/operations/putv2objectsobjectrecords";
import type { PutV2ObjectsObjectRecordsRecordIdRequest } from "attio-js/models/operations/putv2objectsobjectrecordsrecordid";
import type { AttioCause } from "#errors/index";
import { Attio } from "attio-js";
import { Config, Effect, Redacted } from "effect";
import {
  AttioAttributesCreateCause,
  AttioAttributesCreateSelectOptionCause,
  AttioAttributesGetCause,
  AttioAttributesListCause,
  AttioAttributesListSelectOptionsCause,
  AttioAttributesListStatusesCause,
  AttioAttributesUpdateCause,
  AttioAttributesUpdateOptionCause,
  AttioCommentsCreateCause,
  AttioCommentsDeleteCause,
  AttioCommentsGetCause,
  AttioCreateCause,
  AttioEntriesAssertCause,
  AttioEntriesAttributesValuesListCause,
  AttioEntriesCreateCause,
  AttioEntriesDeleteCause,
  AttioEntriesGetEntryCause,
  AttioEntriesOverwriteCause,
  AttioEntriesQueryCause,
  AttioEntriesUpdateCause,
  AttioError,
  AttioListsCreateCause,
  AttioListsGetCause,
  AttioListsListAllCause,
  AttioListsUpdateCause,
  AttioMetaIdentifyCause,
  AttioNotesCreateCause,
  AttioNotesDeleteCause,
  AttioNotesGetCause,
  AttioNotesListCause,
  AttioObjectsCreateCause,
  AttioObjectsGetCause,
  AttioObjectsListCause,
  AttioObjectsPartialUpdateCause,
  AttioRecordsAssertCause,
  AttioRecordsCreateCause,
  AttioRecordsDeleteCause,
  AttioRecordsGetCause,
  AttioRecordsListAttributeValuesCause,
  AttioRecordsListEntriesCause,
  AttioRecordsPartialUpdateCause,
  AttioRecordsQueryCause,
  AttioRecordsUpdateCause,
  AttioStatusesCreateCause,
  AttioStatusesUpdateCause,
  AttioTasksCreateCause,
  AttioTasksDeleteCause,
  AttioTasksGetCause,
  AttioTasksListCause,
  AttioTasksUpdateCause,
  AttioThreadsGetCause,
  AttioThreadsListCause,
  AttioWebhooksCreateCause,
  AttioWebhooksDeleteCause,
  AttioWebhooksGetCause,
  AttioWebhooksListCause,
  AttioWebhooksPartialUpdateCause,
  AttioWorkspaceMembersGetCause,
  AttioWorkspaceMembersListCause,
} from "#errors/index";

const fetchOptions = (signal: AbortSignal) => ({
  fetchOptions: {
    signal,
  },
});

const call = <A>(
  span: string,
  message: string,
  makeCause: (error: unknown) => AttioCause,
  run: (signal: AbortSignal) => Promise<A>,
) =>
  Effect.tryPromise({
    try: run,
    catch: (error) =>
      new AttioError({
        message,
        cause: makeCause(error),
      }),
  }).pipe(Effect.withSpan(span));

export class AttioService extends Effect.Service<AttioService>()(
  "@reintersect/effect/services/AttioService",
  {
    effect: Effect.gen(function* () {
      const attioKey = yield* Config.redacted("ATTIO_API_KEY");
      const attio = yield* Effect.try({
        try: () =>
          new Attio({
            apiKey: Redacted.value(attioKey),
          }),
        catch: (error) =>
          new AttioError({
            message: "Failed to create Attio client",
            cause: new AttioCreateCause({ originalError: error }),
          }),
      }).pipe(Effect.withSpan("attio.createClient"));

      return {
        objects: {
          list: call(
            "attio.objects.list",
            "Failed to list objects",
            (error) => new AttioObjectsListCause({ originalError: error }),
            (signal) => attio.objects.list(fetchOptions(signal)),
          ),
          create: (request: PostV2ObjectsRequest) =>
            call(
              "attio.objects.create",
              "Failed to create object",
              (error) => new AttioObjectsCreateCause({ originalError: error }),
              (signal) => attio.objects.create(request, fetchOptions(signal)),
            ),
          get: (request: GetV2ObjectsObjectRequest) =>
            call(
              "attio.objects.get",
              "Failed to get object",
              (error) => new AttioObjectsGetCause({ originalError: error }),
              (signal) => attio.objects.get(request, fetchOptions(signal)),
            ),
          partialUpdate: (request: PatchV2ObjectsObjectRequest) =>
            call(
              "attio.objects.partialUpdate",
              "Failed to partially update object",
              (error) => new AttioObjectsPartialUpdateCause({ originalError: error }),
              (signal) => attio.objects.partialUpdate(request, fetchOptions(signal)),
            ),
        },
        attributes: {
          list: (request: GetV2TargetIdentifierAttributesRequest) =>
            call(
              "attio.attributes.list",
              "Failed to list attributes",
              (error) => new AttioAttributesListCause({ originalError: error }),
              (signal) => attio.attributes.list(request, fetchOptions(signal)),
            ),
          create: (request: PostV2TargetIdentifierAttributesRequest) =>
            call(
              "attio.attributes.create",
              "Failed to create attribute",
              (error) => new AttioAttributesCreateCause({ originalError: error }),
              (signal) => attio.attributes.create(request, fetchOptions(signal)),
            ),
          get: (request: GetV2TargetIdentifierAttributesAttributeRequest) =>
            call(
              "attio.attributes.get",
              "Failed to get attribute",
              (error) => new AttioAttributesGetCause({ originalError: error }),
              (signal) => attio.attributes.get(request, fetchOptions(signal)),
            ),
          update: (request: PatchV2TargetIdentifierAttributesAttributeRequest) =>
            call(
              "attio.attributes.update",
              "Failed to update attribute",
              (error) => new AttioAttributesUpdateCause({ originalError: error }),
              (signal) => attio.attributes.update(request, fetchOptions(signal)),
            ),
          listSelectOptions: (request: GetV2TargetIdentifierAttributesAttributeOptionsRequest) =>
            call(
              "attio.attributes.listSelectOptions",
              "Failed to list attribute select options",
              (error) => new AttioAttributesListSelectOptionsCause({ originalError: error }),
              (signal) => attio.attributes.listSelectOptions(request, fetchOptions(signal)),
            ),
          createSelectOption: (request: PostV2TargetIdentifierAttributesAttributeOptionsRequest) =>
            call(
              "attio.attributes.createSelectOption",
              "Failed to create attribute select option",
              (error) => new AttioAttributesCreateSelectOptionCause({ originalError: error }),
              (signal) => attio.attributes.createSelectOption(request, fetchOptions(signal)),
            ),
          updateOption: (request: PatchV2TargetIdentifierAttributesAttributeOptionsOptionRequest) =>
            call(
              "attio.attributes.updateOption",
              "Failed to update attribute option",
              (error) => new AttioAttributesUpdateOptionCause({ originalError: error }),
              (signal) => attio.attributes.updateOption(request, fetchOptions(signal)),
            ),
          listStatuses: (request: GetV2TargetIdentifierAttributesAttributeStatusesRequest) =>
            call(
              "attio.attributes.listStatuses",
              "Failed to list attribute statuses",
              (error) => new AttioAttributesListStatusesCause({ originalError: error }),
              (signal) => attio.attributes.listStatuses(request, fetchOptions(signal)),
            ),
          statuses: {
            create: (request: PostV2TargetIdentifierAttributesAttributeStatusesRequest) =>
              call(
                "attio.attributes.statuses.create",
                "Failed to create attribute status",
                (error) => new AttioStatusesCreateCause({ originalError: error }),
                (signal) => attio.attributes.statuses.create(request, fetchOptions(signal)),
              ),
            update: (request: PatchV2TargetIdentifierAttributesAttributeStatusesStatusRequest) =>
              call(
                "attio.attributes.statuses.update",
                "Failed to update attribute status",
                (error) => new AttioStatusesUpdateCause({ originalError: error }),
                (signal) => attio.attributes.statuses.update(request, fetchOptions(signal)),
              ),
          },
        },
        records: {
          query: (request: PostV2ObjectsObjectRecordsQueryRequest) =>
            call(
              "attio.records.query",
              "Failed to query records",
              (error) => new AttioRecordsQueryCause({ originalError: error }),
              (signal) => attio.records.query(request, fetchOptions(signal)),
            ),
          create: (request: PostV2ObjectsObjectRecordsRequest) =>
            call(
              "attio.records.create",
              "Failed to create record",
              (error) => new AttioRecordsCreateCause({ originalError: error }),
              (signal) => attio.records.create(request, fetchOptions(signal)),
            ),
          assert: (request: PutV2ObjectsObjectRecordsRequest) =>
            call(
              "attio.records.assert",
              "Failed to assert record",
              (error) => new AttioRecordsAssertCause({ originalError: error }),
              (signal) => attio.records.assert(request, fetchOptions(signal)),
            ),
          get: (request: GetV2ObjectsObjectRecordsRecordIdRequest) =>
            call(
              "attio.records.get",
              "Failed to get record",
              (error) => new AttioRecordsGetCause({ originalError: error }),
              (signal) => attio.records.get(request, fetchOptions(signal)),
            ),
          partialUpdate: (request: PatchV2ObjectsObjectRecordsRecordIdRequest) =>
            call(
              "attio.records.partialUpdate",
              "Failed to partially update record",
              (error) => new AttioRecordsPartialUpdateCause({ originalError: error }),
              (signal) => attio.records.partialUpdate(request, fetchOptions(signal)),
            ),
          update: (request: PutV2ObjectsObjectRecordsRecordIdRequest) =>
            call(
              "attio.records.update",
              "Failed to update record",
              (error) => new AttioRecordsUpdateCause({ originalError: error }),
              (signal) => attio.records.update(request, fetchOptions(signal)),
            ),
          delete: (request: DeleteV2ObjectsObjectRecordsRecordIdRequest) =>
            call(
              "attio.records.delete",
              "Failed to delete record",
              (error) => new AttioRecordsDeleteCause({ originalError: error }),
              (signal) => attio.records.delete(request, fetchOptions(signal)),
            ),
          listAttributeValues: (
            request: GetV2ObjectsObjectRecordsRecordIdAttributesAttributeValuesRequest,
          ) =>
            call(
              "attio.records.listAttributeValues",
              "Failed to list record attribute values",
              (error) => new AttioRecordsListAttributeValuesCause({ originalError: error }),
              (signal) => attio.records.listAttributeValues(request, fetchOptions(signal)),
            ),
          listEntries: (request: GetV2ObjectsObjectRecordsRecordIdEntriesRequest) =>
            call(
              "attio.records.listEntries",
              "Failed to list record entries",
              (error) => new AttioRecordsListEntriesCause({ originalError: error }),
              (signal) => attio.records.listEntries(request, fetchOptions(signal)),
            ),
        },
        lists: {
          listAll: call(
            "attio.lists.listAll",
            "Failed to list lists",
            (error) => new AttioListsListAllCause({ originalError: error }),
            (signal) => attio.lists.listAll(fetchOptions(signal)),
          ),
          create: (request: PostV2ListsRequest) =>
            call(
              "attio.lists.create",
              "Failed to create list",
              (error) => new AttioListsCreateCause({ originalError: error }),
              (signal) => attio.lists.create(request, fetchOptions(signal)),
            ),
          get: (request: GetV2ListsListRequest) =>
            call(
              "attio.lists.get",
              "Failed to get list",
              (error) => new AttioListsGetCause({ originalError: error }),
              (signal) => attio.lists.get(request, fetchOptions(signal)),
            ),
          update: (request: PatchV2ListsListRequest) =>
            call(
              "attio.lists.update",
              "Failed to update list",
              (error) => new AttioListsUpdateCause({ originalError: error }),
              (signal) => attio.lists.update(request, fetchOptions(signal)),
            ),
        },
        entries: {
          query: (request: PostV2ListsListEntriesQueryRequest) =>
            call(
              "attio.entries.query",
              "Failed to query entries",
              (error) => new AttioEntriesQueryCause({ originalError: error }),
              (signal) => attio.entries.query(request, fetchOptions(signal)),
            ),
          create: (request: PostV2ListsListEntriesRequest) =>
            call(
              "attio.entries.create",
              "Failed to create entry",
              (error) => new AttioEntriesCreateCause({ originalError: error }),
              (signal) => attio.entries.create(request, fetchOptions(signal)),
            ),
          assert: (request: PutV2ListsListEntriesRequest) =>
            call(
              "attio.entries.assert",
              "Failed to assert entry",
              (error) => new AttioEntriesAssertCause({ originalError: error }),
              (signal) => attio.entries.assert(request, fetchOptions(signal)),
            ),
          getEntry: (request: GetV2ListsListEntriesEntryIdRequest) =>
            call(
              "attio.entries.getEntry",
              "Failed to get entry",
              (error) => new AttioEntriesGetEntryCause({ originalError: error }),
              (signal) => attio.entries.getEntry(request, fetchOptions(signal)),
            ),
          update: (request: PatchV2ListsListEntriesEntryIdRequest) =>
            call(
              "attio.entries.update",
              "Failed to update entry",
              (error) => new AttioEntriesUpdateCause({ originalError: error }),
              (signal) => attio.entries.update(request, fetchOptions(signal)),
            ),
          overwrite: (request: PutV2ListsListEntriesEntryIdRequest) =>
            call(
              "attio.entries.overwrite",
              "Failed to overwrite entry",
              (error) => new AttioEntriesOverwriteCause({ originalError: error }),
              (signal) => attio.entries.overwrite(request, fetchOptions(signal)),
            ),
          delete: (request: DeleteV2ListsListEntriesEntryIdRequest) =>
            call(
              "attio.entries.delete",
              "Failed to delete entry",
              (error) => new AttioEntriesDeleteCause({ originalError: error }),
              (signal) => attio.entries.delete(request, fetchOptions(signal)),
            ),
          attributes: {
            values: {
              list: (request: GetV2ListsListEntriesEntryIdAttributesAttributeValuesRequest) =>
                call(
                  "attio.entries.attributes.values.list",
                  "Failed to list entry attribute values",
                  (error) => new AttioEntriesAttributesValuesListCause({ originalError: error }),
                  (signal) => attio.entries.attributes.values.list(request, fetchOptions(signal)),
                ),
            },
          },
        },
        workspaceMembers: {
          list: call(
            "attio.workspaceMembers.list",
            "Failed to list workspace members",
            (error) => new AttioWorkspaceMembersListCause({ originalError: error }),
            (signal) => attio.workspaceMembers.list(fetchOptions(signal)),
          ),
          get: (request: GetV2WorkspaceMembersWorkspaceMemberIdRequest) =>
            call(
              "attio.workspaceMembers.get",
              "Failed to get workspace member",
              (error) => new AttioWorkspaceMembersGetCause({ originalError: error }),
              (signal) => attio.workspaceMembers.get(request, fetchOptions(signal)),
            ),
        },
        notes: {
          list: (request: GetV2NotesRequest) =>
            call(
              "attio.notes.list",
              "Failed to list notes",
              (error) => new AttioNotesListCause({ originalError: error }),
              (signal) => attio.notes.list(request, fetchOptions(signal)),
            ),
          create: (request: PostV2NotesRequest) =>
            call(
              "attio.notes.create",
              "Failed to create note",
              (error) => new AttioNotesCreateCause({ originalError: error }),
              (signal) => attio.notes.create(request, fetchOptions(signal)),
            ),
          get: (request: GetV2NotesNoteIdRequest) =>
            call(
              "attio.notes.get",
              "Failed to get note",
              (error) => new AttioNotesGetCause({ originalError: error }),
              (signal) => attio.notes.get(request, fetchOptions(signal)),
            ),
          delete: (request: DeleteV2NotesNoteIdRequest) =>
            call(
              "attio.notes.delete",
              "Failed to delete note",
              (error) => new AttioNotesDeleteCause({ originalError: error }),
              (signal) => attio.notes.delete(request, fetchOptions(signal)),
            ),
        },
        tasks: {
          list: (request: GetV2TasksRequest) =>
            call(
              "attio.tasks.list",
              "Failed to list tasks",
              (error) => new AttioTasksListCause({ originalError: error }),
              (signal) => attio.tasks.list(request, fetchOptions(signal)),
            ),
          create: (request: PostV2TasksRequest) =>
            call(
              "attio.tasks.create",
              "Failed to create task",
              (error) => new AttioTasksCreateCause({ originalError: error }),
              (signal) => attio.tasks.create(request, fetchOptions(signal)),
            ),
          get: (request: GetV2TasksTaskIdRequest) =>
            call(
              "attio.tasks.get",
              "Failed to get task",
              (error) => new AttioTasksGetCause({ originalError: error }),
              (signal) => attio.tasks.get(request, fetchOptions(signal)),
            ),
          update: (request: PatchV2TasksTaskIdRequest) =>
            call(
              "attio.tasks.update",
              "Failed to update task",
              (error) => new AttioTasksUpdateCause({ originalError: error }),
              (signal) => attio.tasks.update(request, fetchOptions(signal)),
            ),
          delete: (request: DeleteV2TasksTaskIdRequest) =>
            call(
              "attio.tasks.delete",
              "Failed to delete task",
              (error) => new AttioTasksDeleteCause({ originalError: error }),
              (signal) => attio.tasks.delete(request, fetchOptions(signal)),
            ),
        },
        threads: {
          list: (request: GetV2ThreadsRequest) =>
            call(
              "attio.threads.list",
              "Failed to list threads",
              (error) => new AttioThreadsListCause({ originalError: error }),
              (signal) => attio.threads.list(request, fetchOptions(signal)),
            ),
          get: (request: GetV2ThreadsThreadIdRequest) =>
            call(
              "attio.threads.get",
              "Failed to get thread",
              (error) => new AttioThreadsGetCause({ originalError: error }),
              (signal) => attio.threads.get(request, fetchOptions(signal)),
            ),
        },
        comments: {
          create: (request: PostV2CommentsRequest) =>
            call(
              "attio.comments.create",
              "Failed to create comment",
              (error) => new AttioCommentsCreateCause({ originalError: error }),
              (signal) => attio.comments.create(request, fetchOptions(signal)),
            ),
          get: (request: GetV2CommentsCommentIdRequest) =>
            call(
              "attio.comments.get",
              "Failed to get comment",
              (error) => new AttioCommentsGetCause({ originalError: error }),
              (signal) => attio.comments.get(request, fetchOptions(signal)),
            ),
          delete: (request: DeleteV2CommentsCommentIdRequest) =>
            call(
              "attio.comments.delete",
              "Failed to delete comment",
              (error) => new AttioCommentsDeleteCause({ originalError: error }),
              (signal) => attio.comments.delete(request, fetchOptions(signal)),
            ),
        },
        webhooks: {
          list: (request: GetV2WebhooksRequest) =>
            call(
              "attio.webhooks.list",
              "Failed to list webhooks",
              (error) => new AttioWebhooksListCause({ originalError: error }),
              (signal) => attio.webhooks.list(request, fetchOptions(signal)),
            ),
          create: (request: PostV2WebhooksRequest) =>
            call(
              "attio.webhooks.create",
              "Failed to create webhook",
              (error) => new AttioWebhooksCreateCause({ originalError: error }),
              (signal) => attio.webhooks.create(request, fetchOptions(signal)),
            ),
          get: (request: GetV2WebhooksWebhookIdRequest) =>
            call(
              "attio.webhooks.get",
              "Failed to get webhook",
              (error) => new AttioWebhooksGetCause({ originalError: error }),
              (signal) => attio.webhooks.get(request, fetchOptions(signal)),
            ),
          partialUpdate: (request: PatchV2WebhooksWebhookIdRequest) =>
            call(
              "attio.webhooks.partialUpdate",
              "Failed to partially update webhook",
              (error) => new AttioWebhooksPartialUpdateCause({ originalError: error }),
              (signal) => attio.webhooks.partialUpdate(request, fetchOptions(signal)),
            ),
          delete: (request: DeleteV2WebhooksWebhookIdRequest) =>
            call(
              "attio.webhooks.delete",
              "Failed to delete webhook",
              (error) => new AttioWebhooksDeleteCause({ originalError: error }),
              (signal) => attio.webhooks.delete(request, fetchOptions(signal)),
            ),
        },
        meta: {
          identify: call(
            "attio.meta.identify",
            "Failed to identify Attio token",
            (error) => new AttioMetaIdentifyCause({ originalError: error }),
            (signal) => attio.meta.identify(fetchOptions(signal)),
          ),
        },
      };
    }),
  },
) {}
