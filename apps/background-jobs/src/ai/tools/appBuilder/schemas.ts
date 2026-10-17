import { Schema } from "effect";

const AppIdParameter = Schema.String.pipe(Schema.minLength(1), Schema.maxLength(64));

export const AppVersionParameters = {
  appId: Schema.propertySignature(AppIdParameter).annotations({
    description:
      "The app id from `version.appId` in the JSON that `reintersect deploy --preview --json` printed. Never guess it.",
  }),
  versionId: Schema.propertySignature(AppIdParameter).annotations({
    description:
      "The version id from `version.id` in the JSON that `reintersect deploy --preview --json` printed.",
  }),
};

export const LinkAppRepositoryParameters = {
  appId: AppVersionParameters.appId,
  repositoryId: Schema.propertySignature(AppIdParameter).annotations({
    description:
      "The repositoryId from ListHostedRepositories or CreateHostedRepository. Never guess it.",
  }),
};
