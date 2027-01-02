import { NextResponse } from "next/server";
import { adminSessionHash } from "@/lib/adminAuth";

export async function POST(req: Request) {
  const { password } = await req.json();
  const adminPassword = process.env.ADMIN_PASSWORD;
  if (!adminPassword) {
    return NextResponse.json({ ok: false, error: "ADMIN_PASSWORD 環境變數未設定" }, { status: 500 });
  }
  if (password !== adminPassword) {
    return NextResponse.json({ ok: false, error: "密碼錯誤" }, { status: 401 });
  }
  const res = NextResponse.json({ ok: true });
  res.cookies.set("admin_session", adminSessionHash(adminPassword), {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "strict",
    path: "/",
    maxAge: 60 * 60 * 8,
  });
  return res;
}
