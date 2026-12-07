"use client";

import Link from "next/link";
import { FormEvent, useState } from "react";
import { api, setAccessToken } from "../../lib/api";

export default function LoginPage() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault(); setBusy(true); setError("");
    try {
      const result = await api<{ accessToken: string; user: { role: string } }>("/auth/login", { method: "POST", body: JSON.stringify({ email, password }) });
      setAccessToken(result.accessToken);
      window.location.href = result.user.role === "ADMIN" ? "/admin" : result.user.role === "ORGANIZER" ? "/organizer" : "/dashboard";
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Unable to log in"); }
    finally { setBusy(false); }
  }

  return <main className="container flex min-h-[70vh] items-center justify-center py-12"><section className="card w-full max-w-md p-8">
    <p className="font-bold text-violet">WELCOME BACK</p><h1 className="mt-2 text-3xl font-black">Log in to Gatherly</h1><p className="mt-2 text-slate-600">Pick up where your next great story begins.</p>
    <form onSubmit={submit} className="mt-7 space-y-4">
      <label className="block text-sm font-bold">Email<input required type="email" autoComplete="email" className="field mt-2" value={email} onChange={(e) => setEmail(e.target.value)} /></label>
      <label className="block text-sm font-bold">Password<input required type="password" autoComplete="current-password" className="field mt-2" value={password} onChange={(e) => setPassword(e.target.value)} /></label>
      {error && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-700">{error}</p>}
      <button className="button w-full" disabled={busy}>{busy ? "Signing in…" : "Log in"}</button>
    </form>
    <p className="mt-6 text-center text-sm text-slate-600">New to Gatherly? <Link href="/register" className="font-bold text-violet">Create an account</Link></p>
  </section></main>;
}
