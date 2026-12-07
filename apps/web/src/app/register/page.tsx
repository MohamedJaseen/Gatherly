"use client";

import Link from "next/link";
import { FormEvent, useState } from "react";
import { api, setAccessToken } from "../../lib/api";

export default function RegisterPage() {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault(); setBusy(true); setError("");
    try {
      const result = await api<{ accessToken: string }>("/auth/register", { method: "POST", body: JSON.stringify({ name, email, password }) });
      setAccessToken(result.accessToken);
      window.location.href = "/dashboard";
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Unable to create account"); }
    finally { setBusy(false); }
  }

  return <main className="container flex min-h-[70vh] items-center justify-center py-12"><section className="card w-full max-w-md p-8">
    <p className="font-bold text-violet">GET STARTED</p><h1 className="mt-2 text-3xl font-black">Find your people.</h1><p className="mt-2 text-slate-600">Create an attendee account and discover what’s happening.</p>
    <form onSubmit={submit} className="mt-7 space-y-4">
      <label className="block text-sm font-bold">Your name<input required minLength={2} maxLength={100} autoComplete="name" className="field mt-2" value={name} onChange={(e) => setName(e.target.value)} /></label>
      <label className="block text-sm font-bold">Email<input required type="email" autoComplete="email" className="field mt-2" value={email} onChange={(e) => setEmail(e.target.value)} /></label>
      <label className="block text-sm font-bold">Password<input required type="password" minLength={10} maxLength={72} autoComplete="new-password" className="field mt-2" value={password} onChange={(e) => setPassword(e.target.value)} /><span className="mt-1 block text-xs font-normal text-slate-500">At least 10 characters.</span></label>
      {error && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-700">{error}</p>}
      <button className="button w-full" disabled={busy}>{busy ? "Creating account…" : "Create account"}</button>
    </form>
    <p className="mt-6 text-center text-sm text-slate-600">Already a member? <Link href="/login" className="font-bold text-violet">Log in</Link></p>
  </section></main>;
}
