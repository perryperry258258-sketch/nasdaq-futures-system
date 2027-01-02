import crypto from "crypto";

export function adminSessionHash(password: string): string {
  return crypto.createHash("sha256").update(password).digest("hex");
}

export function checkAdminSession(req: Request): boolean {
  const adminPassword = process.env.ADMIN_PASSWORD;
  if (!adminPassword) return false;
  const expectedHash = adminSessionHash(adminPassword);
  const cookieHeader = req.headers.get("cookie") || "";
  const match = cookieHeader.match(/(?:^|;\s*)admin_session=([^;]+)/);
  if (!match) return false;
  const provided = Buffer.from(match[1]);
  const expected = Buffer.from(expectedHash);
  if (provided.length !== expected.length) return false;
  return crypto.timingSafeEqual(provided, expected);
}
