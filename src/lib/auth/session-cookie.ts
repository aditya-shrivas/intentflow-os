import crypto from "crypto";

export const SESSION_COOKIE_NAME = "intentflow_session";
export const ORG_COOKIE_NAME = "intentflow_org";

interface SignedPayload {
  userId: string;
  email: string;
  exp: number;
}

const DEV_FALLBACK_SECRET = "intentflow-dev-session-secret-change-in-production";

function getSecret(): string | null {
  const configured = process.env.AUTH_SESSION_SECRET?.trim();
  if (process.env.NODE_ENV === "production") {
    if (!configured || configured === DEV_FALLBACK_SECRET || configured.length < 16) {
      return null;
    }
    return configured;
  }
  return configured || DEV_FALLBACK_SECRET;
}

export function isDevAuthFallbackAllowed(): boolean {
  return process.env.NODE_ENV !== "production";
}

export function signSessionToken(userId: string, email: string): string {
  const secret = getSecret();
  if (!secret) {
    throw new Error(
      "AUTH_SESSION_SECRET must be configured with a strong secret in production."
    );
  }
  const payload: SignedPayload = {
    userId,
    email,
    exp: Date.now() + 1000 * 60 * 60 * 24 * 7, // 7 days
  };
  const encoded = Buffer.from(JSON.stringify(payload)).toString("base64url");
  const sig = crypto
    .createHmac("sha256", secret)
    .update(encoded)
    .digest("base64url");
  return `${encoded}.${sig}`;
}

export function verifySessionToken(token: string | undefined): SignedPayload | null {
  if (!token) return null;
  const secret = getSecret();
  if (!secret) return null;
  const parts = token.split(".");
  if (parts.length !== 2) return null;
  const [encoded, sig] = parts;
  const expected = crypto
    .createHmac("sha256", secret)
    .update(encoded)
    .digest("base64url");

  const sigBuf = Buffer.from(sig);
  const expectedBuf = Buffer.from(expected);
  if (
    sigBuf.length !== expectedBuf.length ||
    !crypto.timingSafeEqual(sigBuf, expectedBuf)
  ) {
    return null;
  }

  try {
    const parsed = JSON.parse(
      Buffer.from(encoded, "base64url").toString("utf8")
    ) as SignedPayload;
    if (!parsed.userId || !parsed.email || parsed.exp < Date.now()) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}
