import type { ExternalReferenceDetails } from "#schema/externalReferences/index";
import { Option, Schema } from "effect";
import { ConnectorResourceIntegrationDetailsSchema } from "#schema/connectorResources";

export const isRestrictedReferenceDetails = (details: ExternalReferenceDetails) =>
  details.provider === "integration" &&
  !(details.access === "granted" && details.visibility === "public");

const isGrantedIntegrationRecord = (details: unknown) =>
  Option.exists(
    Schema.decodeUnknownOption(ConnectorResourceIntegrationDetailsSchema)(details),
    ({ access }) => access === "granted",
  );

export const keepsGrantedIntegration = (stored: unknown, details: ExternalReferenceDetails) =>
  details.provider === "integration" &&
  details.access !== "granted" &&
  isGrantedIntegrationRecord(stored);
