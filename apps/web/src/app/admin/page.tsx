"use client";

import { useEffect, useState } from "react";
import { api, getAccessToken } from "../../lib/api";

type PendingEvent = { id: string; title: string; description: string; startsAt: string; organizer: { name: string }; category: { name: string }; venue: { city: string } };
type Application = { id: string; organization: string; description: string; user: { name: string; email: string } };

export default function AdminPage() {
  const [events, setEvents] = useState<PendingEvent[]>([]);
  const [applications, setApplications] = useState<Application[]>([]);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  async function load() {
    const [eventData, applicationData] = await Promise.all([
      api<{ events: PendingEvent[] }>("/admin/events/pending"),
      api<{ applications: Application[] }>("/admin/organizer-applications")
    ]);
    setEvents(eventData.events); setApplications(applicationData.applications);
  }
  useEffect(() => {
    if (getAccessToken()) load().catch((reason: unknown) => setError(reason instanceof Error ? reason.message : "Unable to load admin queue"));
    else setError("Log in with an administrator account to review submissions.");
  }, []);
  async function decideEvent(id: string, approved: boolean) {
    await api(`/admin/events/${id}/decision`, { method: "POST", body: JSON.stringify({ approved }) });
    setNotice(approved ? "Event approved and published." : "Event rejected.");
    await load();
  }
  async function decideApplication(id: string, approved: boolean) {
    await api(`/admin/organizer-applications/${id}/decision`, { method: "POST", body: JSON.stringify({ approved }) });
    setNotice(approved ? "Organizer access approved." : "Organizer application rejected.");
    await load();
  }
  return <main className="container min-h-[65vh] py-12">
    <p className="font-bold text-violet">GATHERLY ADMIN</p><h1 className="mt-2 text-4xl font-black">Review queue</h1><p className="mt-3 text-slate-600">Moderate events and approve organizer access.</p>
    {error && <p role="alert" className="mt-6 rounded-xl bg-amber-50 p-4 text-amber-800">{error}</p>}
    {notice && <p role="status" className="mt-6 rounded-xl bg-emerald-50 p-4 text-emerald-800">{notice}</p>}
    <h2 className="mb-4 mt-10 text-xl font-black">Pending events <span className="text-slate-400">({events.length})</span></h2>
    <div className="space-y-4">{events.map((event) => <article key={event.id} className="card p-5">
      <div className="flex flex-wrap items-start justify-between gap-4"><div><h3 className="text-lg font-bold">{event.title}</h3><p className="mt-1 text-sm text-slate-500">{event.category.name} · {event.venue.city} · {new Date(event.startsAt).toLocaleString()} · by {event.organizer.name}</p></div>
        <div className="flex gap-2"><button className="button !bg-emerald-600" onClick={() => decideEvent(event.id, true)}>Approve</button><button className="button !bg-red-600" onClick={() => decideEvent(event.id, false)}>Reject</button></div></div>
      <p className="mt-4 line-clamp-3 text-sm leading-6 text-slate-600">{event.description}</p>
    </article>)}</div>
    <h2 className="mb-4 mt-10 text-xl font-black">Organizer applications <span className="text-slate-400">({applications.length})</span></h2>
    <div className="space-y-4">{applications.map((application) => <article key={application.id} className="card flex flex-wrap items-center justify-between gap-4 p-5">
      <div><h3 className="font-bold">{application.organization}</h3><p className="mt-1 text-sm text-slate-500">{application.user.name} · {application.user.email}</p><p className="mt-2 text-sm text-slate-600">{application.description}</p></div>
      <div className="flex gap-2"><button className="button !bg-emerald-600" onClick={() => decideApplication(application.id, true)}>Approve access</button><button className="button !bg-red-600" onClick={() => decideApplication(application.id, false)}>Reject</button></div>
    </article>)}</div>
  </main>;
}
