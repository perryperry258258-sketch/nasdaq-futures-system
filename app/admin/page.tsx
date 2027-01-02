"use client";

import { useEffect, useState } from "react";
import Link from "next/link";

export default function AdminPage() {
  const [loggedIn, setLoggedIn] = useState(false);
  const [checking, setChecking] = useState(true);
  const [password, setPassword] = useState("");
  const [loginError, setLoginError] = useState<string | null>(null);
  const [loginLoading, setLoginLoading] = useState(false);

  useEffect(() => {
    (async () => {
      try {
        const res = await fetch("/api/admin/paper-h1a");
        setLoggedIn(res.ok);
      } catch {
        setLoggedIn(false);
      }
      setChecking(false);
    })();
  }, []);

  const handleLogin = async () => {
    setLoginLoading(true);
    setLoginError(null);
    try {
      const res = await fetch("/api/admin-login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        setLoginError(data.error || "登入失敗");
        setLoginLoading(false);
        return;
      }
      setLoggedIn(true);
    } catch (err) {
      setLoginError((err as Error).message);
    }
    setLoginLoading(false);
  };

  if (checking) {
    return <main className="max-w-md mx-auto px-4 pt-24 text-center text-sm text-subtext">檢查登入狀態中…</main>;
  }

  if (!loggedIn) {
    return (
      <main className="max-w-md mx-auto px-4 pt-24">
        <h1 className="text-xl font-display font-bold tracking-tight mb-4 text-center">後台管理</h1>
        <p className="text-xs text-subtext mb-4 leading-relaxed">
          這裡只給管理員查看 H1a 紙上交易。密碼由伺服器環境變數 ADMIN_PASSWORD 設定。
        </p>
        <input
          type="password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          placeholder="管理密碼"
          className="w-full bg-panel2 border border-border rounded-xl px-3 text-lg mb-3"
          style={{ minHeight: 44 }}
          onKeyDown={(e) => {
            if (e.key === "Enter") handleLogin();
          }}
        />
        {loginError && <div className="text-xs text-bear mb-3">{loginError}</div>}
        <button
          onClick={handleLogin}
          disabled={loginLoading}
          className="btn-primary w-full bg-brand/15 text-brand border border-brand/40 text-sm"
        >
          {loginLoading ? "登入中…" : "登入"}
        </button>
      </main>
    );
  }

  return (
    <main className="max-w-md mx-auto px-4 pt-8 pb-10">
      <h1 className="text-xl font-display font-bold tracking-tight mb-2">後台管理</h1>
      <p className="text-xs text-subtext leading-relaxed mb-4">
        H1a 是伺服器端前瞻紙上測試，只記錄模擬訊號與成交，不會連接券商，也不會送出真實訂單。
      </p>
      <Link href="/admin/paper" className="inline-block text-sm text-info">
        查看 H1a 紙上交易 →
      </Link>
    </main>
  );
}
