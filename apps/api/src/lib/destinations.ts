import { isIP } from "node:net";
import dns from "node:dns/promises";
import net from "node:net";
import tls from "node:tls";

import type { AppConfig } from "../config.js";
import { AppError } from "./http.js";

export function validateRtmpUrl(input: string) {
  let url: URL;

  try {
    url = new URL(input);
  } catch {
    throw new AppError("Invalid RTMP URL.", 400);
  }

  if (!["rtmp:", "rtmps:"].includes(url.protocol)) {
    throw new AppError("Destination URL must use rtmp:// or rtmps://.", 400);
  }

  if (!url.hostname) {
    throw new AppError("Destination host is required.", 400);
  }

  return url;
}

export async function assertSafeDestinationHost(config: AppConfig, url: URL) {
  if (config.ALLOW_PRIVATE_RTMP_DESTINATIONS) {
    return;
  }

  const hostname = url.hostname.toLowerCase();

  if (hostname === "localhost") {
    throw new AppError("Local destination hosts are blocked by SSRF policy.", 400);
  }

  const addresses = isIP(hostname)
    ? [{ address: hostname, family: isIP(hostname) }]
    : await dns.lookup(hostname, { all: true });

  for (const address of addresses) {
    if (isPrivateAddress(address.address)) {
      throw new AppError("Private or loopback destination hosts are blocked by SSRF policy.", 400);
    }
  }
}

export async function testRtmpConnection(config: AppConfig, rawUrl: string) {
  const url = validateRtmpUrl(rawUrl);
  await assertSafeDestinationHost(config, url);

  const port = Number(url.port || (url.protocol === "rtmps:" ? 443 : 1935));

  return new Promise<{ latencyMs: number; status: "ok" }>((resolve, reject) => {
    const startedAt = Date.now();
    const onConnect = () => {
      socket.end();
      resolve({ status: "ok", latencyMs: Date.now() - startedAt });
    };

    const socket =
      url.protocol === "rtmps:"
        ? tls.connect({ host: url.hostname, port, timeout: 3000 }, onConnect)
        : net.connect({ host: url.hostname, port, timeout: 3000 }, onConnect);

    socket.once("error", (error) => {
      reject(new AppError(`Destination connection failed: ${error.message}`, 400));
    });
    socket.once("timeout", () => {
      socket.destroy();
      reject(new AppError("Destination connection timed out.", 400));
    });
  });
}

function isPrivateAddress(address: string) {
  if (address === "::1") {
    return true;
  }

  if (address.includes(":")) {
    return address.startsWith("fc") || address.startsWith("fd") || address.startsWith("fe80:");
  }

  const [a = 0, b = 0] = address.split(".").map(Number);

  return (
    a === 10 ||
    a === 127 ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168)
  );
}
