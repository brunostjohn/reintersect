import { RecordStoryEditDefinition } from "#jobDefinitions/recordStoryEdit";
import { implementJob } from "#lib/jobs/index";
import { logStoryEditRecordFailure, recordStoryEdit } from "#stories/edits/record";

export const RecordStoryEdit = implementJob(RecordStoryEditDefinition, {
  run: recordStoryEdit,
  onFinalFailure: logStoryEditRecordFailure,
});
