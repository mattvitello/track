import { timingSafeEqual } from "node:crypto";

export function isMusicCronAuthorized(authorization: string | undefined, secret: string | undefined) {
  if (!secret || secret.length < 32) return false;
  const expected = Buffer.from(`Bearer ${secret}`);
  const received = Buffer.from(authorization ?? "");
  return received.length === expected.length && timingSafeEqual(received, expected);
}
