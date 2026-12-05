import { BlockList, isIP } from "node:net";

// Published origin-facing ranges from https://www.cloudflare.com/ips/.
const cloudflare = new BlockList();
for (const cidr of [
  "173.245.48.0/20", "103.21.244.0/22", "103.22.200.0/22", "103.31.4.0/22",
  "141.101.64.0/18", "108.162.192.0/18", "190.93.240.0/20", "188.114.96.0/20",
  "197.234.240.0/22", "198.41.128.0/17", "162.158.0.0/15", "104.16.0.0/13",
  "104.24.0.0/14", "172.64.0.0/13", "131.0.72.0/22",
  "2400:cb00::/32", "2606:4700::/32", "2803:f800::/32", "2405:b500::/32",
  "2405:8100::/32", "2a06:98c0::/29", "2c0f:f248::/32",
]) {
  const [address, prefix] = cidr.split("/");
  if (address) cloudflare.addSubnet(address, Number(prefix), address.includes(":") ? "ipv6" : "ipv4");
}

export function normalizeIp(value?: string | string[]) {
  if (typeof value !== "string") return null;
  const ip = value.trim().toLowerCase().replace(/^::ffff:/, "");
  if (ip === "::1") return "127.0.0.1";
  const version = ip.includes("%") ? 0 : isIP(ip);
  if (version === 6) return new URL(`http://[${ip}]/`).hostname.slice(1, -1);
  return version === 4 ? ip : null;
}

export function vercelClientIp(headers: Record<string, string | string[] | undefined>) {
  const peer = normalizeIp(headers["x-vercel-forwarded-for"]);
  if (peer && headers.host === "track.mattvitello.com" &&
      cloudflare.check(peer, peer.includes(":") ? "ipv6" : "ipv4")) {
    return normalizeIp(headers["cf-connecting-ip"]);
  }
  return peer;
}
