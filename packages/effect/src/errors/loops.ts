import { Schema } from "effect";

export class LoopsCreateCause extends Schema.TaggedError<LoopsCreateCause>()("LoopsCreateCause", {
  originalError: Schema.Unknown,
}) {}

export class LoopsTestApiKeyCause extends Schema.TaggedError<LoopsTestApiKeyCause>()(
  "LoopsTestApiKeyCause",
  {
    originalError: Schema.Unknown,
  },
) {}

export class LoopsCreateContactCause extends Schema.TaggedError<LoopsCreateContactCause>()(
  "LoopsCreateContactCause",
  {
    originalError: Schema.Unknown,
  },
) {}

export class LoopsUpdateContactCause extends Schema.TaggedError<LoopsUpdateContactCause>()(
  "LoopsUpdateContactCause",
  {
    originalError: Schema.Unknown,
  },
) {}

export class LoopsFindContactCause extends Schema.TaggedError<LoopsFindContactCause>()(
  "LoopsFindContactCause",
  {
    originalError: Schema.Unknown,
  },
) {}

export class LoopsDeleteContactCause extends Schema.TaggedError<LoopsDeleteContactCause>()(
  "LoopsDeleteContactCause",
  {
    originalError: Schema.Unknown,
  },
) {}

export class LoopsCheckContactSuppressionCause extends Schema.TaggedError<LoopsCheckContactSuppressionCause>()(
  "LoopsCheckContactSuppressionCause",
  {
    originalError: Schema.Unknown,
  },
) {}

export class LoopsRemoveContactSuppressionCause extends Schema.TaggedError<LoopsRemoveContactSuppressionCause>()(
  "LoopsRemoveContactSuppressionCause",
  {
    originalError: Schema.Unknown,
  },
) {}

export class LoopsCreateContactPropertyCause extends Schema.TaggedError<LoopsCreateContactPropertyCause>()(
  "LoopsCreateContactPropertyCause",
  {
    originalError: Schema.Unknown,
  },
) {}

export class LoopsGetCustomPropertiesCause extends Schema.TaggedError<LoopsGetCustomPropertiesCause>()(
  "LoopsGetCustomPropertiesCause",
  {
    originalError: Schema.Unknown,
  },
) {}

export class LoopsGetMailingListsCause extends Schema.TaggedError<LoopsGetMailingListsCause>()(
  "LoopsGetMailingListsCause",
  {
    originalError: Schema.Unknown,
  },
) {}

export class LoopsSendEventCause extends Schema.TaggedError<LoopsSendEventCause>()(
  "LoopsSendEventCause",
  {
    originalError: Schema.Unknown,
  },
) {}

export class LoopsSendTransactionalEmailCause extends Schema.TaggedError<LoopsSendTransactionalEmailCause>()(
  "LoopsSendTransactionalEmailCause",
  {
    originalError: Schema.Unknown,
  },
) {}

export class LoopsGetTransactionalEmailsCause extends Schema.TaggedError<LoopsGetTransactionalEmailsCause>()(
  "LoopsGetTransactionalEmailsCause",
  {
    originalError: Schema.Unknown,
  },
) {}

export const LoopsCause = Schema.Union(
  LoopsCreateCause,
  LoopsTestApiKeyCause,
  LoopsCreateContactCause,
  LoopsUpdateContactCause,
  LoopsFindContactCause,
  LoopsDeleteContactCause,
  LoopsCheckContactSuppressionCause,
  LoopsRemoveContactSuppressionCause,
  LoopsCreateContactPropertyCause,
  LoopsGetCustomPropertiesCause,
  LoopsGetMailingListsCause,
  LoopsSendEventCause,
  LoopsSendTransactionalEmailCause,
  LoopsGetTransactionalEmailsCause,
);
export type LoopsCause = Schema.Schema.Type<typeof LoopsCause>;

export class LoopsError extends Schema.TaggedError<LoopsError>()("LoopsError", {
  message: Schema.String,
  cause: LoopsCause,
}) {}
