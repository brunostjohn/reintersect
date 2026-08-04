import type { FlexibleSchema, Tool, UIDataTypes, UIMessage, UITools } from "ai";

export type InferUIMessageData<T extends UIMessage> =
  T extends UIMessage<unknown, infer DATA_TYPES> ? DATA_TYPES : UIDataTypes;
export type InferUIMessageTools<T extends UIMessage> =
  T extends UIMessage<unknown, UIDataTypes, infer TOOLS> ? TOOLS : UITools;

export interface ValidUIMessageOptions<UI_MESSAGE extends UIMessage> {
  metadataSchema?: FlexibleSchema<UIMessage["metadata"]>;
  dataSchemas?: {
    [NAME in keyof InferUIMessageData<UI_MESSAGE> & string]?: FlexibleSchema<
      InferUIMessageData<UI_MESSAGE>[NAME]
    >;
  };
  tools?: {
    [NAME in keyof InferUIMessageTools<UI_MESSAGE> & string]?: Tool<
      InferUIMessageTools<UI_MESSAGE>[NAME]["input"],
      InferUIMessageTools<UI_MESSAGE>[NAME]["output"]
    >;
  };
}
