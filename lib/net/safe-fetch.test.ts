// @vitest-environment node
import { EventEmitter } from "node:events";
import { PassThrough } from "node:stream";
import type { RequestOptions } from "node:https";
import { describe, expect, it, vi } from "vitest";
import { embeddedIpv4, isPublicAddress } from "./addresses";
import {
  checkUrl,
  guardedLookup,
  safeFetch,
  type RequestLike,
  type ResponseLike,
  type SafeFetchDeps,
} from "./safe-fetch";

describe("isPublicAddress", () => {
  it.each([
    "127.0.0.1",
    "127.255.255.254",
    "10.1.2.3",
    "172.16.0.1",
    "172.31.255.255",
    "192.168.1.1",
    "169.254.169.254", // cloud metadata
    "100.64.0.1", // CGNAT
    "0.0.0.0",
    "224.0.0.1",
    "255.255.255.255",
    "192.0.2.10",
    "198.18.0.1",
    "::",
    "::1",
    "fe80::1",
    "fc00::1",
    "fd12:3456::1",
    "ff02::1",
    "2001:db8::1",
    "::ffff:127.0.0.1", // IPv4-mapped loopback
    "::ffff:7f00:1", // the same, hex form
    "::ffff:169.254.169.254",
    "::ffff:10.0.0.1",
    "64:ff9b::a9fe:a9fe", // NAT64 of 169.254.169.254
    "2002:7f00:0001::1", // 6to4 of 127.0.0.1
    "::127.0.0.1", // IPv4-compatible (deprecated)
  ])("refuses %s", (address) => {
    expect(isPublicAddress(address)).toBe(false);
  });

  it.each([
    "8.8.8.8",
    "1.1.1.1",
    "151.101.1.69",
    "2606:4700:4700::1111",
    "::ffff:8.8.8.8",
    "2002:0808:0808::1",
  ])("allows %s", (address) => {
    expect(isPublicAddress(address)).toBe(true);
  });

  it("refuses anything that is not an IP address", () => {
    expect(isPublicAddress("example.com")).toBe(false);
    expect(isPublicAddress("")).toBe(false);
  });

  it("finds IPv4 addresses inside IPv6 ones", () => {
    expect(embeddedIpv4("::ffff:192.168.0.1")).toBe("192.168.0.1");
    expect(embeddedIpv4("64:ff9b::0808:0808")).toBe("8.8.8.8");
    expect(embeddedIpv4("2606:4700::1111")).toBeNull();
    expect(embeddedIpv4("not:an:address")).toBeNull();
  });
});

describe("checkUrl", () => {
  it.each([
    "http://example.com/a.png", // not https
    "https://example.com:8443/a.png", // port
    "https://user:pw@example.com/a.png", // credentials
    "https://127.0.0.1/a.png",
    "https://2130706433/a.png", // decimal 127.0.0.1
    "https://0x7f.1/a.png", // hex shorthand
    "https://[::1]/a.png",
    "https://[::ffff:169.254.169.254]/a.png",
    "https://169.254.169.254/latest/meta-data",
    "https://localhost/a.png",
    "https://printer.local/a.png",
    "ftp://example.com/a.png",
    "javascript:alert(1)",
    "not a url",
  ])("refuses %s", (url) => {
    expect(checkUrl(url)).toBeNull();
  });

  it("accepts public https URLs", () => {
    expect(checkUrl("https://images.example.com/a.png?x=1")?.hostname).toBe("images.example.com");
    expect(checkUrl("https://8.8.8.8/a.png")).not.toBeNull();
  });
});

type Answer = { address: string; family: number }[];

function lookupFrom(answers: Record<string, Answer | Error>) {
  return vi.fn(
    (
      hostname: string,
      _options: { all: true },
      callback: (error: NodeJS.ErrnoException | null, addresses: Answer) => void,
    ) => {
      const answer = answers[hostname];
      if (answer instanceof Error) callback(answer, []);
      else callback(null, answer ?? []);
    },
  );
}

describe("guardedLookup", () => {
  it("fails when any resolved address is not public, even if another one is", async () => {
    const lookup = guardedLookup(
      lookupFrom({
        "mixed.test": [
          { address: "8.8.8.8", family: 4 },
          { address: "10.0.0.1", family: 4 },
        ],
      }),
    );
    const error = await new Promise((resolve) => lookup("mixed.test", {}, (e) => resolve(e)));
    expect(error).toMatchObject({ code: "EBLOCKED" });
  });

  it("pins the connection to a checked public address", async () => {
    const lookup = guardedLookup(
      lookupFrom({ "ok.test": [{ address: "93.184.216.34", family: 4 }] }),
    );
    const result = await new Promise((resolve) =>
      lookup("ok.test", {}, (e, address, family) => resolve({ e, address, family })),
    );
    expect(result).toEqual({ e: null, address: "93.184.216.34", family: 4 });
  });
});

interface FakeAnswer {
  status: number;
  headers?: Record<string, string>;
  body?: Buffer[];
  hang?: boolean;
}

class FakeRequest extends EventEmitter implements RequestLike {
  constructor(private readonly start: () => void) {
    super();
  }
  end() {
    this.start();
  }
  destroy(error?: Error) {
    if (error) this.emit("error", error);
  }
}

class FakeResponse extends PassThrough implements ResponseLike {
  constructor(
    readonly statusCode: number,
    readonly headers: Record<string, string>,
  ) {
    super();
  }
}

type LookupOption = (host: string, options: unknown, done: (error: Error | null) => void) => void;
const isLookup = (value: unknown): value is LookupOption => typeof value === "function";

/**
 * A fake `https.request`: resolves the host through the given `lookup` option like a socket does,
 * then answers from the table (keyed by host + path).
 */
function fakeServer(responses: Record<string, FakeAnswer>) {
  const calls: RequestOptions[] = [];
  const request = vi.fn((options: RequestOptions, callback: (response: ResponseLike) => void) => {
    calls.push(options);
    const req: FakeRequest = new FakeRequest(() => {
      const respond = () => {
        const answer = responses[`${options.hostname}${options.path}`];
        if (!answer) return req.emit("error", new Error("ECONNREFUSED"));
        if (answer.hang) return;
        const response = new FakeResponse(answer.status, answer.headers ?? {});
        callback(response);
        for (const chunk of answer.body ?? []) response.write(chunk);
        response.end();
      };
      if (isLookup(options.lookup)) {
        options.lookup(String(options.hostname), {}, (error) =>
          error ? req.emit("error", error) : respond(),
        );
      } else respond();
    });
    options.signal?.addEventListener("abort", () => req.emit("error", new Error("aborted")));
    return req;
  });
  return { request, calls };
}

const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47]);
const options = { maxBytes: 1024, allowedTypes: ["image/png", "image/jpeg"] };

function deps(answers: Record<string, Answer | Error>, responses: Record<string, FakeAnswer>) {
  const server = fakeServer(responses);
  const value: SafeFetchDeps = { lookup: lookupFrom(answers), request: server.request };
  return { deps: value, calls: server.calls };
}

describe("safeFetch", () => {
  const publicHost = { "img.test": [{ address: "93.184.216.34", family: 4 }] };

  it("downloads an image from a public host without sending credentials", async () => {
    const { deps: d, calls } = deps(publicHost, {
      "img.test/a.png": { status: 200, headers: { "content-type": "image/png" }, body: [PNG] },
    });
    const result = await safeFetch("https://img.test/a.png", options, d);
    expect(result).toEqual({
      ok: true,
      bytes: PNG,
      contentType: "image/png",
      finalUrl: "https://img.test/a.png",
    });
    expect(Object.keys(calls[0]?.headers ?? {}).sort()).toEqual(["accept", "user-agent"]);
    expect(calls[0]?.agent).toBe(false);
  });

  it("refuses a host name that resolves to a private address", async () => {
    const { deps: d } = deps(
      { "evil.test": [{ address: "169.254.169.254", family: 4 }] },
      {
        "evil.test/latest/meta-data": {
          status: 200,
          headers: { "content-type": "image/png" },
          body: [PNG],
        },
      },
    );
    expect(await safeFetch("https://evil.test/latest/meta-data", options, d)).toEqual({
      ok: false,
      reason: "blockedAddress",
    });
  });

  it("refuses an IPv6-mapped private answer", async () => {
    const { deps: d } = deps({ "v6.test": [{ address: "::ffff:10.0.0.1", family: 6 }] }, {});
    expect(await safeFetch("https://v6.test/a.png", options, d)).toMatchObject({
      reason: "blockedAddress",
    });
  });

  it("checks every redirect and refuses one that points inside", async () => {
    const { deps: d } = deps(publicHost, {
      "img.test/a.png": { status: 302, headers: { location: "https://127.0.0.1/secret" } },
    });
    expect(await safeFetch("https://img.test/a.png", options, d)).toEqual({
      ok: false,
      reason: "blockedAddress",
    });
  });

  it("refuses a redirect to a host name resolving inside, and a downgrade to http", async () => {
    const { deps: d } = deps(
      { ...publicHost, "inside.test": [{ address: "192.168.1.10", family: 4 }] },
      {
        "img.test/a.png": { status: 301, headers: { location: "https://inside.test/x.png" } },
        "img.test/b.png": { status: 301, headers: { location: "http://img.test/b.png" } },
      },
    );
    expect(await safeFetch("https://img.test/a.png", options, d)).toMatchObject({
      reason: "blockedAddress",
    });
    expect(await safeFetch("https://img.test/b.png", options, d)).toMatchObject({
      reason: "blockedAddress",
    });
  });

  it("follows at most three redirects", async () => {
    const hop = (n: number): FakeAnswer => ({
      status: 302,
      headers: { location: `https://img.test/${n + 1}` },
    });
    const { deps: d } = deps(publicHost, {
      "img.test/0": hop(0),
      "img.test/1": hop(1),
      "img.test/2": hop(2),
      "img.test/3": { status: 200, headers: { "content-type": "image/png" }, body: [PNG] },
      "img.test/4": { status: 200, headers: { "content-type": "image/png" }, body: [PNG] },
    });
    expect(await safeFetch("https://img.test/0", options, d)).toMatchObject({
      ok: true,
      finalUrl: "https://img.test/3",
    });
    const { deps: d2 } = deps(publicHost, {
      "img.test/0": hop(0),
      "img.test/1": hop(1),
      "img.test/2": hop(2),
      "img.test/3": hop(3),
    });
    expect(await safeFetch("https://img.test/0", options, d2)).toEqual({
      ok: false,
      reason: "tooManyRedirects",
    });
  });

  it("cuts the body off at the byte limit, whatever Content-Length says", async () => {
    const { deps: d } = deps(publicHost, {
      "img.test/big.png": {
        status: 200,
        headers: { "content-type": "image/png", "content-length": "10" },
        body: [Buffer.alloc(600), Buffer.alloc(600)],
      },
    });
    expect(await safeFetch("https://img.test/big.png", options, d)).toEqual({
      ok: false,
      reason: "tooLarge",
    });
  });

  it("refuses types outside the list and error statuses", async () => {
    const { deps: d } = deps(publicHost, {
      "img.test/a.svg": { status: 200, headers: { "content-type": "image/svg+xml" }, body: [PNG] },
      "img.test/missing.png": { status: 404 },
    });
    expect(await safeFetch("https://img.test/a.svg", options, d)).toMatchObject({
      reason: "unsupportedType",
    });
    expect(await safeFetch("https://img.test/missing.png", options, d)).toMatchObject({
      reason: "httpError",
    });
  });

  it("gives up after the total timeout", async () => {
    const { deps: d } = deps(publicHost, { "img.test/slow.png": { status: 200, hang: true } });
    expect(
      await safeFetch("https://img.test/slow.png", { ...options, totalTimeoutMs: 20 }, d),
    ).toEqual({ ok: false, reason: "timeout" });
  });

  it("reports DNS failures as network errors and invalid input as invalid", async () => {
    const { deps: d } = deps({ "gone.test": new Error("ENOTFOUND") }, {});
    expect(await safeFetch("https://gone.test/a.png", options, d)).toMatchObject({
      reason: "network",
    });
    expect(await safeFetch("http://img.test/a.png", options, d)).toEqual({
      ok: false,
      reason: "invalidUrl",
    });
  });
});
