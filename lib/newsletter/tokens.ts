import crypto from "crypto";

/**
 * Generate a cryptographically random hex token (default 32 bytes = 64 hex chars).
 * Server-side only — never expose raw confirmation tokens in database rows or logs.
 */
export function generateToken(bytes = 32): string {
  return crypto.randomBytes(bytes).toString("hex");
}

/**
 * Return the lowercase SHA-256 hex digest of a string.
 * Used to hash confirmation tokens and client IP addresses before persistence.
 */
export function sha256Hex(value: string): string {
  return crypto.createHash("sha256").update(value).digest("hex");
}
