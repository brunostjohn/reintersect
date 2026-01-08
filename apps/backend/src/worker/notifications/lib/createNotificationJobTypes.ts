import { Job } from "bullmq";
import { ZodObject, z } from "zod";
import { digestPayloadSchema } from "./utils";

export interface Notification {
  primaryAction?:
    | {
        label: string;
        url: string;
      }
    | undefined;
  secondaryAction?:
    | {
        label: string;
        url: string;
      }
    | undefined;
  tags: string[];
  deleteKeys: string[];
  subject: string;
  body: string;
  redirectUrl?: string;
  data: Record<string, unknown>;
  avatar?: string;
}

export interface DigestOptions {
  key: string;
  amount: number;
  unit: "minutes" | "hours" | "days" | "seconds" | "weeks" | "months";
}

export interface CreateUndigestedNotificationJobOptions<
  Id extends string,
  Validator extends ZodObject<T>,
  T extends z.ZodRawShape,
  Shape extends z.infer<Validator>,
> {
  id: Id;
  payload: Validator;
  membersToNotify:
    | ((payload: Shape, actorId?: string) => Promise<string[]>)
    | ((payload: Shape, actorId?: string) => string[])
    | string[];
  digest?: undefined;
  create: ((payload: Shape) => Promise<Notification>) | ((payload: Shape) => Notification);
}

export interface CreateDigestedNotificationJobOptions<
  Id extends string,
  Validator extends ZodObject<T>,
  T extends z.ZodRawShape,
  Shape extends z.infer<Validator>,
> {
  id: Id;
  payload: Validator;
  membersToNotify:
    | ((payload: Shape, actorId?: string) => Promise<string[]>)
    | ((payload: Shape, actorId?: string) => string[])
    | string[];
  digest: DigestOptions;
  createFirst: ((payload: Shape) => Promise<Notification>) | ((payload: Shape) => Notification);
  createDigested:
    | ((payload: Shape, eventIdx: string[]) => Promise<Notification>)
    | ((payload: Shape, eventIdx: string[]) => Notification);
  extractGroupId: ((payload: Shape) => string) | ((payload: Shape) => Promise<string>);
  extractId: ((payload: Shape) => string) | ((payload: Shape) => Promise<string>);
}

export type CreateNotificationJobOptions<
  Id extends string,
  Validator extends ZodObject<T>,
  T extends z.ZodRawShape,
  Shape extends z.infer<Validator>,
  Digest extends DigestOptions | undefined = undefined,
> = Digest extends DigestOptions
  ? CreateDigestedNotificationJobOptions<Id, Validator, T, Shape>
  : CreateUndigestedNotificationJobOptions<Id, Validator, T, Shape>;

export type CreateUndigestedNotificationJobReturn<
  Id extends string,
  Validator extends ZodObject<T>,
  T extends z.ZodRawShape,
  Shape extends z.infer<Validator>,
> = {
  id: Id;
  payload: Validator;
  isDigested: false;
  run: (payload: Shape, actorId?: string) => void | Promise<void>;
  isJob: (jobId: string) => boolean;
  parsePayload: (payloadUnknown: unknown) => Shape;
  runWrapped: (job: Job) => void | Promise<void>;
};

export type CreateDigestedNotificationJobReturn<
  Id extends string,
  Validator extends ZodObject<T>,
  T extends z.ZodRawShape,
  Shape extends z.infer<Validator>,
> = {
  id: Id;
  isDigested: true;
  payload: Validator;
  first: {
    id: `${Id}-first`;
    run: (payload: Shape, actorId?: string) => void | Promise<void>;
    isJob: (jobId: string) => boolean;
    parsePayload: (payloadUnknown: unknown) => Shape;
    runWrapped: (job: Job) => void | Promise<void>;
  };
  digested: {
    id: `${Id}-digested`;
    payload: typeof digestPayloadSchema;
    isDigested: true;
    run: (payload: z.infer<typeof digestPayloadSchema>) => void | Promise<void>;
    isJob: (jobId: string) => boolean;
    parsePayload: (payloadUnknown: unknown) => z.infer<typeof digestPayloadSchema>;
  };
};

export type CreateNotificationJobReturn<
  Id extends string,
  Validator extends ZodObject<T>,
  T extends z.ZodRawShape,
  Shape extends z.infer<Validator>,
  Digest extends DigestOptions | undefined,
> = Digest extends DigestOptions
  ? CreateDigestedNotificationJobReturn<Id, Validator, T, Shape>
  : CreateUndigestedNotificationJobReturn<Id, Validator, T, Shape>;
