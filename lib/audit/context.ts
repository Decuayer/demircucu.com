import "server-only";
import { isIP } from "node:net";
import { headers } from "next/headers";
import { isRequestId, newRequestId, REQUEST_ID_HEADER } from "@/lib/http/request-id";

export interface RequestContext {
  requestId: string;
  ipAddress: string | null;
  userAgent: string | null;
}

/** First valid IP of the forwarding headers; never a value that is not an IP address. */
function clientAddress(h: Headers): string | null {
  const candidate =
    h.get("x-forwarded-for")?.split(",")[0]?.trim() || h.get("x-real-ip")?.trim() || "";
  return isIP(candidate) ? candidate : null;
}

/** Who and where for an audit record, from the current request. */
export async function requestContext(): Promise<RequestContext> {
  const h = await headers();
  const forwarded = h.get(REQUEST_ID_HEADER);
  const platform = h.get("x-vercel-id")?.slice(0, 128) ?? null;
  return {
    requestId: isRequestId(forwarded) ? forwarded : (platform ?? newRequestId()),
    ipAddress: clientAddress(h),
    userAgent: h.get("user-agent")?.slice(0, 512) ?? null,
  };
}
