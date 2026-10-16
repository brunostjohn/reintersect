import type {
  DiscordConnectCall,
  DiscordConnectClient,
  DiscordConnectReadCall,
  DiscordConnectSendCall,
  DiscordUploadFile,
} from "./types";
import { Buffer } from "node:buffer";
import { makeURLSearchParams } from "@discordjs/rest";
import { Effect } from "effect";
import { botRequest, execute, read, send } from "#services/discord/request";

interface DiscordConnectTokenSendCall<A, I> extends DiscordConnectSendCall<A, I> {
  readonly files?: ReadonlyArray<DiscordUploadFile>;
}

export const botRead = <A, I>(
  { rest, botToken }: DiscordConnectClient,
  { operation, schema, route, query }: DiscordConnectReadCall<A, I>,
) =>
  Effect.flatMap(botToken, (token) =>
    read({
      operation,
      schema,
      run: (signal) =>
        rest.get(route, { ...botRequest(token, signal), query: makeURLSearchParams(query) }),
    }),
  );

export const botSend = <A, I>(
  { rest, botToken }: DiscordConnectClient,
  { operation, schema, method, route, query, body }: DiscordConnectSendCall<A, I>,
) =>
  Effect.flatMap(botToken, (token) =>
    send({
      operation,
      schema,
      run: (signal) =>
        rest[method](route, {
          ...botRequest(token, signal),
          query: makeURLSearchParams(query),
          body,
        }),
    }),
  );

export const botExecute = (
  { rest, botToken }: DiscordConnectClient,
  { operation, method, route, query, body }: DiscordConnectCall,
) =>
  Effect.flatMap(botToken, (token) =>
    execute({
      operation,
      run: (signal) =>
        rest[method](route, {
          ...botRequest(token, signal),
          query: makeURLSearchParams(query),
          body,
        }),
    }),
  ).pipe(Effect.asVoid);

export const tokenSend = <A, I>(
  { rest }: DiscordConnectClient,
  { operation, schema, method, route, query, body, files }: DiscordConnectTokenSendCall<A, I>,
) =>
  send({
    operation,
    schema,
    run: (signal) =>
      rest[method](route, {
        auth: false,
        signal,
        query: makeURLSearchParams(query),
        body,
        files: files?.map(({ data, name, contentType }) => ({
          data: Buffer.from(data),
          name,
          contentType,
        })),
      }),
  });

export const tokenExecute = (
  { rest }: DiscordConnectClient,
  { operation, method, route, query, body }: DiscordConnectCall,
) =>
  execute({
    operation,
    run: (signal) =>
      rest[method](route, { auth: false, signal, query: makeURLSearchParams(query), body }),
  }).pipe(Effect.asVoid);
