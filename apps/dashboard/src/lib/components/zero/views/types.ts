import type { ReadonlyJSONValue } from "@rocicorp/zero";

export type QueryResultDetails = Readonly<
  | {
      type: "complete";
    }
  | {
      type: "unknown";
    }
  | QueryErrorDetails
>;

type QueryErrorDetails = {
  type: "error";
  refetch: () => void;
  error:
    | {
        type: "app";
        queryName: string;
        details: ReadonlyJSONValue;
      }
    | {
        type: "http";
        queryName: string;
        status: number;
        details: ReadonlyJSONValue;
      };
};
