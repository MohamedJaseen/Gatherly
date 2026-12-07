"use client";

import Link from "next/link";
import { FormEvent, useState } from "react";
import { api, getAccessToken } from "../../../lib/api";

export default function OrganizerApplicationPage() {
  const [organization, setOrganization] = useState("");
  const [description, setDescription] = useState("");
  const [error, setError] = useState("");
  const [submitted, setSubmitted] = useState(false);
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault(); setBusy(true); setError("");
    if (!getAccessToken()) { setError("Log in with an attendee account before applying."); setBusy(false); return; }
    try {
      await api("/organizer/applications", { method: "POST", body: JSON.stringify({ organization, description }) });
      setSubmitted(true);
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Unable to submit application"); }
    finally { setBusy(false); }
  }

  return <main className="container min-h-[65vh] max-w-2xl py-12">
    <p className="font-bold text-violet">HOST ON GATHERLY</p><h1 className="mt-2 text-4xl font-black">Bring your community together.</h1>
    <p className="mt-3 text-slate-600">Tell us about your organization. An administrator will review your request before organizer tools are enabled.</p>
    {submitted ? <div role="status" className="card mt-8 p-6"><h2 className="text-xl font-black">Application submitted</h2><p className="mt-2 text-slate-600">Your request is in the review queue. Organizer tools will be available after approval.</p><Link className="mt-4 inline-block font-bold text-violet" href="/dashboard">Back to dashboard →</Link></div> :
      <form className="card mt-8 space-y-5 p-6" onSubmit={submit}>
        <label className="block text-sm font-bold">Organization or collective<input required minLength={2} maxLength={150} className="field mt-2" value={organization} onChange={(e) => setOrganization(e.target.value)} /></label>
        <label className="block text-sm font-bold">What do you plan to host?<textarea required minLength={20} maxLength={3000} rows={6} className="field mt-2" value={description} onChange={(e) => setDescription(e.target.value)} /></label>
        {error && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-700">{error}</p>}
        <button className="button" disabled={busy}>{busy ? "Submitting…" : "Submit organizer application"}</button>
      </form>}
  </main>;
}
