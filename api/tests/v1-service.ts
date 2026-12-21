import type { V1Service } from "../src/v1-proxy.ts";

export const findFreePort = (): number => {
  using listener = Deno.listen({ hostname: "127.0.0.1", port: 0 });
  return listener.addr.port;
};

export const V1_DOWN: V1Service = {
  url: `http://127.0.0.1:${findFreePort()}`,
  timeoutMilliseconds: 5_000,
};
