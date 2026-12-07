"use client";

import Link from "next/link";
import { FormEvent, useCallback, useEffect, useState } from "react";
import { api } from "../../lib/api";

type EventSummary = {
  id: string; slug: string; title: string; description: string; startsAt: string;
  category: { name: string }; venue: { city: string }; ticketTypes: Array<{ price: number }>;
};
type EventResponse = { events: EventSummary[]; total: number };

export default function EventsPage() {
  const [events, setEvents] = useState<EventSummary[]>([]);
  const [search, setSearch] = useState("");
  const [city, setCity] = useState("");
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState("");

  const load = useCallback(async (query = "") => {
    setBusy(true); setError("");
    try {
      const params = new URLSearchParams();
      if (query) params.set("search", query);
      if (city) params.set("city", city);
      const result = await api<EventResponse>(`/events?${params}`);
      setEvents(result.events);
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Unable to load events"); }
    finally { setBusy(false); }
  }, [city]);
  useEffect(() => { void load(); }, [load]);
  function submit(event: FormEvent) { event.preventDefault(); void load(search); }

  return <main className="container min-h-[65vh] py-12">
    <p className="font-bold text-violet">DISCOVER</p><h1 className="mt-2 text-4xl font-black">Find your next thing.</h1><p className="mt-3 text-slate-600">A good plan is closer than you think.</p>
    <form onSubmit={submit} className="card mt-8 grid gap-3 p-4 md:grid-cols-[1fr_240px_auto]">
      <input className="field" placeholder="Search events by name" value={search} onChange={(event) => setSearch(event.target.value)} />
      <input className="field" placeholder="City" value={city} onChange={(event) => setCity(event.target.value)} />
      <button className="button" type="submit">Search events</button>
    </form>
    {error && <p role="alert" className="mt-6 rounded-xl bg-red-50 p-4 text-red-700">{error}</p>}
    {busy ? <p className="py-12 text-center text-slate-500">Finding events…</p> : events.length ? <div className="mt-8 grid gap-5 md:grid-cols-3">{events.map((event) => <Link key={event.id} href={`/events/${event.slug}`} className="card overflow-hidden transition hover:-translate-y-1 hover:shadow-lg">
      <div className="flex h-36 items-end bg-gradient-to-br from-indigo-500 to-violet p-5"><span className="rounded-full bg-white/20 px-3 py-1 text-xs font-bold text-white">{event.category.name}</span></div>
      <div className="p-5"><p className="text-sm text-slate-500">{new Date(event.startsAt).toLocaleDateString()} · {event.venue.city}</p><h2 className="mt-2 text-lg font-bold">{event.title}</h2><p className="mt-2 line-clamp-2 text-sm text-slate-600">{event.description}</p><p className="mt-4 font-bold">{event.ticketTypes.length ? `From ₹${Math.min(...event.ticketTypes.map((ticket) => ticket.price)) / 100}` : "Free"}</p></div>
    </Link>)}</div> : <div className="py-16 text-center text-slate-500">No events match those filters yet.</div>}
  </main>;
}
