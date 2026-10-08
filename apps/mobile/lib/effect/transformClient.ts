import { HttpClient, HttpClientRequest } from "@effect/platform";
import { auth } from "@/lib/auth";

export const transformClient = <E, R>(
  client: HttpClient.HttpClient.With<E, R>,
): HttpClient.HttpClient.With<E, R> =>
  client.pipe(
    HttpClient.mapRequest((request) => {
      const cookie = auth.getCookie();

      return request.pipe(
        HttpClientRequest.setHeader("cookie", cookie),
        HttpClientRequest.setHeader("x-reintersect-product", "mobile"),
      );
    }),
  );
