import type {
  IntegrationBlockFinalError,
  IntegrationBlockPropsInvalidError,
  IntegrationBlockTypeUnknownError,
  IntegrationBlockUnavailableError,
  IntegrationBlockVersionConflictError,
} from "@reintersect/effect/services";
import { makeReintersectApiValidationIssue } from "@reintersect/api";
import {
  ReintersectAppBlockFinalError,
  ReintersectAppBlockNotFoundError,
  ReintersectAppBlockPropsInvalidError,
  ReintersectAppBlockStateInvalidError,
  ReintersectAppBlockTypeUnknownError,
  ReintersectAppBlockVersionConflictError,
  ReintersectAppResponseInvalidError,
} from "@reintersect/api/apps";
import {
  INTEGRATION_BLOCK_PROPS_MAX_BYTES,
  INTEGRATION_BLOCK_STATE_MAX_BYTES,
} from "@reintersect/effect/services";
import { Array } from "effect";
import { internalError, reintersectApiErrorFields } from "#public/errors";

export const blockNotFound = (blockId: string) =>
  new ReintersectAppBlockNotFoundError({
    ...reintersectApiErrorFields("No block with this ID exists for this install.", [
      "path",
      "blockId",
    ]),
    blockId,
  });

export const blockUnavailable = ({ blockId, reason }: IntegrationBlockUnavailableError) =>
  reason === "removed"
    ? blockNotFound(blockId)
    : internalError("The block is not available right now.");

export const blockFinal = ({ blockId }: IntegrationBlockFinalError) =>
  new ReintersectAppBlockFinalError({
    ...reintersectApiErrorFields("The block is final. A member must reopen it first."),
    blockId,
  });

export const blockVersionConflict = ({
  blockId,
  expectedRevision,
  currentRevision,
}: IntegrationBlockVersionConflictError) =>
  new ReintersectAppBlockVersionConflictError({
    ...reintersectApiErrorFields(`The block changed since version ${expectedRevision}.`, [
      "expectedVersion",
    ]),
    blockId,
    expectedVersion: expectedRevision,
    currentVersion: currentRevision,
  });

interface ValueFailure {
  readonly reason: "tooLarge" | "invalid";
  readonly issues: ReadonlyArray<{
    readonly message: string;
    readonly path: ReadonlyArray<string | number>;
  }>;
}

interface ValueIssuesOptions {
  readonly field: "props" | "state";
  readonly maxBytes: number;
}

const valueIssues = ({ reason, issues }: ValueFailure, { field, maxBytes }: ValueIssuesOptions) =>
  reason === "tooLarge"
    ? [
        makeReintersectApiValidationIssue(`The ${field} must be at most ${maxBytes} bytes.`, [
          field,
        ]),
      ]
    : Array.map(issues, ({ message, path }) =>
        makeReintersectApiValidationIssue(message, [field, ...path]),
      );

export const blockStateInvalid = (failure: ValueFailure, blockId?: string) =>
  new ReintersectAppBlockStateInvalidError({
    ...reintersectApiErrorFields("The state does not match the block's state schema.", ["state"]),
    blockId,
    issues: valueIssues(failure, { field: "state", maxBytes: INTEGRATION_BLOCK_STATE_MAX_BYTES }),
  });

export const blockPropsInvalid = (failure: IntegrationBlockPropsInvalidError) =>
  new ReintersectAppBlockPropsInvalidError({
    ...reintersectApiErrorFields("The props do not match the block's props schema.", ["props"]),
    issues: valueIssues(failure, { field: "props", maxBytes: INTEGRATION_BLOCK_PROPS_MAX_BYTES }),
  });

export const blockTypeUnknown = ({ blockType }: IntegrationBlockTypeUnknownError) =>
  new ReintersectAppBlockTypeUnknownError({
    ...reintersectApiErrorFields(`This app does not declare the block type "${blockType}".`, [
      "type",
    ]),
    blockType,
  });

export const blockDefinitionMissing = () =>
  internalError("The block type is no longer declared by this app.");

export const appResponseInvalid = () =>
  new ReintersectAppResponseInvalidError(
    reintersectApiErrorFields("The app returned something Reintersect couldn't use."),
  );
