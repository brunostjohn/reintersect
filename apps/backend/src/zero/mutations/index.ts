import { CustomMutatorImpl } from "@rocicorp/zero";
import { Schema } from "..";

export type Mutator<TWrappedTransaction, TArgs> = CustomMutatorImpl<
  Schema,
  TWrappedTransaction,
  TArgs
>;
