import "server-only";
import { lookup as dnsLookup, type LookupAddress } from "node:dns";
import { request as httpsRequest, type RequestOptions } from "node:https";
import { isIP } from "node:net";
import { isPublicAddress } from "./addresses";

/**
 * Downloads a user-supplied URL without letting it reach our own network (SSRF guard, G3):
 *
 * - https on the default port only; no credentials, cookies or custom headers are sent;
 * - every address the host name resolves to must be public, checked inside the socket's own
 *   lookup, so the address that is connected to is the address that was checked (no DNS
 *   rebinding between check and connect);
 * - redirects are followed by hand, at most three, each target checked again;
 * - a connect timeout and a total timeout; the body is cut off as soon as it exceeds the byte
 *   limit (the declared Content-Length is not trusted);
 * - the response must declare an allowed content type; the caller still checks the bytes.
 */

export type SafeFetchFailure =
  | "invalidUrl"
  | "blockedAddress"
  | "tooManyRedirects"
  | "httpError"
  | "unsupportedType"
  | "tooLarge"
  | "timeout"
  | "network";

export type SafeFetchResult =
  | { ok: true; bytes: Buffer; contentType: string; finalUrl: string }
  | { ok: false; reason: SafeFetchFailure };

export interface SafeFetchOptions {
  maxBytes: number;
  /** Allowed media types (`image/*` style prefixes are not accepted: list them). */
  allowedTypes: readonly string[];
  maxRedirects?: number;
  connectTimeoutMs?: number;
  totalTimeoutMs?: number;
}

type LookupCallback = (
  error: NodeJS.ErrnoException | null,
  address: string | LookupAddress[],
  family?: number,
) => void;
type Lookup = (hostname: string, options: { all: true }, callback: LookupCallback) => void;

/** The parts of `http.IncomingMessage` the guard uses. */
export interface ResponseLike {
  statusCode?: number | undefined;
  headers: Record<string, string | string[] | undefined>;
  on(event: "data", listener: (chunk: Buffer) => void): unknown;
  on(event: "end", listener: () => void): unknown;
  on(event: "error", listener: (error: Error) => void): unknown;
  resume(): unknown;
  destroy(): unknown;
}

/** The parts of `http.ClientRequest` the guard uses. */
export interface RequestLike {
  on(event: "timeout", listener: () => void): unknown;
  on(event: "error", listener: (error: Error) => void): unknown;
  end(): unknown;
  destroy(error?: Error): unknown;
}

type HttpsRequest = (
  options: RequestOptions,
  callback: (response: ResponseLike) => void,
) => RequestLike;

export interface SafeFetchDeps {
  lookup?: Lookup;
  request?: HttpsRequest;
}

class GuardError extends Error {
  constructor(readonly reason: SafeFetchFailure) {
    super(reason);
    this.name = "GuardError";
  }
}

/** A URL we may request: https, default port, a host name or public IP literal, no user info. */
export function checkUrl(raw: string): URL | null {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return null;
  }
  if (url.protocol !== "https:" || url.port !== "" || url.username || url.password) return null;
  const host = url.hostname.replace(/^\[|\]$/g, "");
  if (isIP(host) && !isPublicAddress(host)) return null;
  if (!host || host === "localhost" || host.endsWith(".localhost") || host.endsWith(".local")) {
    return null;
  }
  return url;
}

/**
 * The socket's lookup: resolves every address and fails unless all of them are public. Passing
 * one checked address back pins the connection to it.
 */
export function guardedLookup(lookup: Lookup) {
  return (
    hostname: string,
    _options: unknown,
    callback: (error: NodeJS.ErrnoException | null, address: string, family: number) => void,
  ) => {
    lookup(hostname, { all: true }, (error, addresses) => {
      if (error) return callback(error, "", 0);
      const list = Array.isArray(addresses) ? addresses : [];
      const first = list[0];
      if (!first || !list.every((entry) => isPublicAddress(entry.address))) {
        const blockedError: NodeJS.ErrnoException = new GuardError("blockedAddress");
        blockedError.code = "EBLOCKED";
        return callback(blockedError, "", 0);
      }
      callback(null, first.address, first.family);
    });
  };
}

function requestOnce(
  url: URL,
  options: Required<Omit<SafeFetchOptions, "allowedTypes">> & { allowedTypes: readonly string[] },
  deps: Required<SafeFetchDeps>,
  signal: AbortSignal,
): Promise<{ redirect: string } | { bytes: Buffer; contentType: string }> {
  return new Promise((resolve, reject) => {
    const host = url.hostname.replace(/^\[|\]$/g, "");
    const req = deps.request(
      {
        protocol: "https:",
        hostname: host,
        port: 443,
        path: `${url.pathname}${url.search}`,
        method: "GET",
        headers: {
          accept: options.allowedTypes.join(", "),
          "user-agent": "demircucu.com image fetch",
        },
        // An IP literal skips the lookup; it was checked by checkUrl.
        lookup: isIP(host) ? undefined : guardedLookup(deps.lookup),
        agent: false,
        signal,
        timeout: options.connectTimeoutMs,
      },
      (response) => {
        const status = response.statusCode ?? 0;
        if (status >= 300 && status < 400) {
          response.resume();
          const location = response.headers.location;
          if (typeof location !== "string" || !location) return reject(new GuardError("httpError"));
          return resolve({ redirect: new URL(location, url).toString() });
        }
        if (status < 200 || status >= 300) {
          response.resume();
          return reject(new GuardError("httpError"));
        }
        const declared = response.headers["content-type"];
        const contentType = (typeof declared === "string" ? declared : "")
          .split(";")[0]!
          .trim()
          .toLowerCase();
        if (!options.allowedTypes.includes(contentType)) {
          response.resume();
          return reject(new GuardError("unsupportedType"));
        }
        const chunks: Buffer[] = [];
        let received = 0;
        response.on("data", (chunk: Buffer) => {
          received += chunk.length;
          if (received > options.maxBytes) {
            response.destroy();
            req.destroy();
            reject(new GuardError("tooLarge"));
            return;
          }
          chunks.push(chunk);
        });
        response.on("end", () => resolve({ bytes: Buffer.concat(chunks), contentType }));
        response.on("error", reject);
      },
    );
    req.on("timeout", () => req.destroy(new GuardError("timeout")));
    req.on("error", reject);
    req.end();
  });
}

function failureOf(error: unknown, signal: AbortSignal): SafeFetchFailure {
  if (error instanceof GuardError) return error.reason;
  if (signal.aborted) return "timeout";
  return "network";
}

export async function safeFetch(
  rawUrl: string,
  options: SafeFetchOptions,
  deps: SafeFetchDeps = {},
): Promise<SafeFetchResult> {
  const settings = {
    maxRedirects: 3,
    connectTimeoutMs: 5_000,
    totalTimeoutMs: 15_000,
    ...options,
  };
  const resolved: Required<SafeFetchDeps> = {
    lookup: deps.lookup ?? ((hostname, opts, callback) => dnsLookup(hostname, opts, callback)),
    request: deps.request ?? httpsRequest,
  };
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), settings.totalTimeoutMs);
  try {
    let current = checkUrl(rawUrl);
    if (!current) return { ok: false, reason: "invalidUrl" };
    for (let hop = 0; ; hop++) {
      const result = await requestOnce(current, settings, resolved, controller.signal);
      if ("bytes" in result) {
        return {
          ok: true,
          bytes: result.bytes,
          contentType: result.contentType,
          finalUrl: current.toString(),
        };
      }
      if (hop >= settings.maxRedirects) return { ok: false, reason: "tooManyRedirects" };
      const next = checkUrl(result.redirect);
      if (!next) return { ok: false, reason: "blockedAddress" };
      current = next;
    }
  } catch (error) {
    return { ok: false, reason: failureOf(error, controller.signal) };
  } finally {
    clearTimeout(timer);
  }
}
