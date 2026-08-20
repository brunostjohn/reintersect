import { Schema } from "effect";

export const UserChild = Schema.Struct({
  avatarUrl: Schema.optional(Schema.NullOr(Schema.String)),
  email: Schema.String,
  id: Schema.String,
  name: Schema.String,
  url: Schema.String,
});

export const CommentChild = Schema.Struct({
  body: Schema.String,
  documentContentId: Schema.optional(Schema.NullOr(Schema.String)),
  id: Schema.String,
  initiativeId: Schema.optional(Schema.NullOr(Schema.String)),
  initiativeUpdateId: Schema.optional(Schema.NullOr(Schema.String)),
  issueId: Schema.optional(Schema.NullOr(Schema.String)),
  projectId: Schema.optional(Schema.NullOr(Schema.String)),
  projectUpdateId: Schema.optional(Schema.NullOr(Schema.String)),
  userId: Schema.optional(Schema.NullOr(Schema.String)),
});

export const TeamChild = Schema.Struct({
  id: Schema.String,
  key: Schema.String,
  name: Schema.String,
});

export const IssueWithDescriptionChild = Schema.Struct({
  description: Schema.optional(Schema.NullOr(Schema.String)),
  id: Schema.String,
  identifier: Schema.String,
  team: TeamChild,
  teamId: Schema.String,
  title: Schema.String,
  url: Schema.String,
});

export const InitiativeChild = Schema.Struct({
  id: Schema.String,
  name: Schema.String,
  url: Schema.String,
});

export const ProjectChild = Schema.Struct({
  id: Schema.String,
  name: Schema.String,
  url: Schema.String,
});

export const DocumentChild = Schema.Struct({
  id: Schema.String,
  initiative: Schema.optional(Schema.NullOr(InitiativeChild)),
  initiativeId: Schema.optional(Schema.NullOr(Schema.String)),
  project: Schema.optional(Schema.NullOr(ProjectChild)),
  projectId: Schema.optional(Schema.NullOr(Schema.String)),
  title: Schema.String,
});

export const ProjectUpdateChild = Schema.Struct({
  body: Schema.String,
  id: Schema.String,
  project: ProjectChild,
  userId: Schema.String,
});

export const DocumentContentChild = Schema.Struct({
  document: Schema.optional(Schema.NullOr(DocumentChild)),
  project: Schema.optional(Schema.NullOr(ProjectChild)),
});

export const ExternalUserChild = Schema.Struct({
  email: Schema.String,
  id: Schema.String,
  name: Schema.String,
});

export const InitiativeUpdateChild = Schema.Struct({
  bodyData: Schema.String,
  editedAt: Schema.String,
  health: Schema.String,
  id: Schema.String,
});

export const IssueChild = Schema.Struct({
  id: Schema.String,
  identifier: Schema.String,
  team: TeamChild,
  teamId: Schema.String,
  title: Schema.String,
  url: Schema.String,
});

export const CustomerChild = Schema.Struct({
  domains: Schema.mutable(Schema.Array(Schema.String)),
  externalIds: Schema.mutable(Schema.Array(Schema.String)),
  id: Schema.String,
  name: Schema.String,
});

export const CustomerStatusChild = Schema.Struct({
  color: Schema.String,
  description: Schema.optional(Schema.NullOr(Schema.String)),
  displayName: Schema.String,
  id: Schema.String,
  name: Schema.String,
  type: Schema.optional(Schema.NullOr(Schema.String)),
});

export const CustomerTierChild = Schema.Struct({
  color: Schema.String,
  description: Schema.optional(Schema.NullOr(Schema.String)),
  displayName: Schema.String,
  id: Schema.String,
  name: Schema.String,
});

export const CycleChild = Schema.Struct({
  endsAt: Schema.String,
  id: Schema.String,
  name: Schema.optional(Schema.NullOr(Schema.String)),
  number: Schema.Number,
  startsAt: Schema.String,
});

export const IssueLabelChild = Schema.Struct({
  color: Schema.String,
  id: Schema.String,
  name: Schema.String,
  parentId: Schema.optional(Schema.NullOr(Schema.String)),
});

export const ProjectMilestoneChild = Schema.Struct({
  id: Schema.String,
  name: Schema.String,
  targetDate: Schema.String,
});

export const WorkflowStateChild = Schema.Struct({
  color: Schema.String,
  id: Schema.String,
  name: Schema.String,
  type: Schema.String,
});

export const ProjectStatusChild = Schema.Struct({
  color: Schema.String,
  id: Schema.String,
  name: Schema.String,
  type: Schema.String,
});

export const ReleasePipelineChild = Schema.Struct({
  id: Schema.String,
  name: Schema.String,
  slugId: Schema.String,
  type: Schema.String,
  url: Schema.String,
});

export const ReleaseStageChild = Schema.Struct({
  color: Schema.String,
  id: Schema.String,
  name: Schema.String,
  position: Schema.Number,
  type: Schema.String,
});
