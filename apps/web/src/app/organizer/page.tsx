"use client";

import Link from "next/link";
import { FormEvent, useEffect, useState } from "react";
import { api, getAccessToken } from "../../lib/api";

type EventItem = { id: string; title: string; status: string; startsAt: string; ticketTypes: Array<{ name: string; price: number; capacity: number; sold: number }>; _count: { bookings: number } };
type Booking = { id: string; user: { name: string; email: string }; event: { title: string; startsAt: string }; items: Array<{ quantity: number; ticketType: { name: string } }> };

export default function OrganizerPage() {
  const [events, setEvents] = useState<EventItem[]>([]);
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [code, setCode] = useState("");
  const [checkin, setCheckin] = useState("");
  const [error, setError] = useState("");
  async function load() {
    const [eventData, bookingData] = await Promise.all([
      api<{ events: EventItem[] }>("/organizer/events"),
      api<{ bookings: Booking[] }>("/organizer/bookings")
    ]);
    setEvents(eventData.events); setBookings(bookingData.bookings);
  }
  useEffect(() => {
    if (getAccessToken()) load().catch((reason: unknown) => setError(reason instanceof Error ? reason.message : "Unable to load organizer data"));
    else setError("Log in with an approved organizer account.");
  }, []);

  async function verifyTicket(event: FormEvent) {
    event.preventDefault(); setCheckin(""); setError("");
    try {
      const result = await api<{ status: string; attendee?: string; event?: string }>("/tickets/verify", { method: "POST", body: JSON.stringify({ code }) });
      setCheckin(`${result.status}: ${result.attendee ?? ""} ${result.event ?? ""}`);
    } catch (reason) { setCheckin(reason instanceof Error ? reason.message : "Ticket check-in failed"); }
  }

  return <main className="container min-h-[65vh] py-12">
    <div className="flex flex-wrap items-end justify-between gap-4"><div><p className="font-bold text-violet">ORGANIZER STUDIO</p><h1 className="mt-2 text-4xl font-black">Your events, in motion.</h1><p className="mt-2 text-slate-600">Manage submissions, track attendees, and check tickets in.</p></div><Link href="/organizer/events/new" className="button">Create an event</Link></div>
    {error && <p role="alert" className="mt-6 rounded-xl bg-amber-50 p-4 text-amber-800">{error}</p>}
    <h2 className="mb-4 mt-10 text-xl font-black">Your events</h2>
    <div className="grid gap-4 md:grid-cols-2">{events.map((event) => <article key={event.id} className="card p-5">
      <div className="flex justify-between gap-3"><h3 className="text-lg font-bold">{event.title}</h3><span className="h-fit rounded-full bg-violet/10 px-3 py-1 text-xs font-bold text-violet">{event.status}</span></div>
      <p className="mt-2 text-sm text-slate-500">{new Date(event.startsAt).toLocaleString()}</p>
      <div className="mt-4 flex gap-5 text-sm text-slate-600"><span>{event._count.bookings} bookings</span><span>{event.ticketTypes.reduce((sum, item) => sum + item.sold, 0)} tickets sold</span><span>₹{event.ticketTypes.reduce((sum, item) => sum + item.price * item.sold, 0) / 100} gross</span></div>
    </article>)}</div>
    <section className="mt-10 grid gap-8 lg:grid-cols-[.8fr_1.2fr]">
      <form className="card h-fit p-6" onSubmit={verifyTicket}><h2 className="text-xl font-black">Ticket check-in</h2><p className="mt-2 text-sm text-slate-600">Enter the ticket’s secure code to validate and mark it used.</p><input className="field mt-4" value={code} onChange={(e) => setCode(e.target.value)} placeholder="Ticket code" minLength={20} required /><button className="button mt-3 w-full">Verify ticket</button>{checkin && <p role="status" className="mt-3 text-sm">{checkin}</p>}</form>
      <div><h2 className="mb-4 text-xl font-black">Confirmed attendees</h2><div className="space-y-3">{bookings.map((booking) => <article key={booking.id} className="card p-4"><div className="font-bold">{booking.user.name} <span className="font-normal text-slate-500">· {booking.user.email}</span></div><p className="mt-1 text-sm text-slate-600">{booking.event.title} · {booking.items.map((item) => `${item.quantity} ${item.ticketType.name}`).join(", ")}</p></article>)}</div></div>
    </section>
  </main>;
}
