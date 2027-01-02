import { createHash, timingSafeEqual } from "crypto";

function sha256Digest(value: string): Buffer {
  return createHash("sha256").update(value, "utf8").digest();
}

function unauthorizedResponse(): Response {
  return Response.json({ error: "Unauthorized" }, { status: 401 });
}

/**
 * Verify `Authorization: Bearer <INTERNAL_CRON_SECRET>` on internal routes.
 *
 * Compares SHA-256 digests via `crypto.timingSafeEqual` so comparison time
 * does not leak secret length. Returns `null` when authorized, or a `401`
 * JSON Response otherwise.
 */
export function requireCronSecret(request: Request): Response | null {
  const expected = process.env.INTERNAL_CRON_SECRET?.trim();
  if (!expected) {
    return unauthorizedResponse();
  }

  const authHeader = request.headers.get("authorization");
  if (!authHeader) {
    return unauthorizedResponse();
  }

  const match = /^Bearer (\S+)$/i.exec(authHeader);
  if (!match) {
    return unauthorizedResponse();
  }

  const provided = match[1];
  if (!provided) {
    return unauthorizedResponse();
  }

  const expectedDigest = sha256Digest(expected);
  const providedDigest = sha256Digest(provided);
  if (!timingSafeEqual(expectedDigest, providedDigest)) {
    return unauthorizedResponse();
  }

  return null;
}
