import { getConnInfo } from "@hono/node-server/conninfo";
import type { Context } from "hono";

export type ClientIpResolver = (c: Context) => string | undefined;

/**
 * Behind a reverse proxy (Cloudflare Tunnel), the client IP comes from the
 * header the proxy sets, e.g. `cf-connecting-ip`. Without one, the socket
 * address is used; never trust a forwarded header the proxy does not set.
 */
export function clientIpResolver(trustedHeader?: string): ClientIpResolver {
  if (trustedHeader) {
    return (c) => {
      const value = c.req.header(trustedHeader)?.trim();
      if (!value) return undefined;
      return value;
    };
  }
  return (c) => {
    try {
      return getConnInfo(c).remote.address;
    } catch {
      // Not served by @hono/node-server (tests): no socket to read.
      return undefined;
    }
  };
}
