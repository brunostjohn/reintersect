import { HttpClient, HttpClientRequest } from "@effect/platform";
import { auth } from "@/lib/auth";

export const transformClient = (client: HttpClient.HttpClient) =>
  client.pipe(
    HttpClient.mapRequest((request) => {
      const cookie = auth.getCookie();

      return request.pipe(HttpClientRequest.setHeader("cookie", cookie));
    }),
  );
