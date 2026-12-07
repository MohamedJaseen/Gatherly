"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { QRCodeSVG } from "qrcode.react";
import { api, getAccessToken, setAccessToken } from "../../lib/api";

type User = { id: string; name: string; email: string; role: string };
type Booking = { id: string; status: string; totalAmount: number; event: { title: string; startsAt: string; venue: { city: string } }; tickets: Array<{ code: string; checkedInAt: string | null }> };

export default function DashboardPage() {
  const [user, setUser] = useState<User | null>(null);
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [error, setError] = useState("");
  useEffect(() => {
    if (!getAccessToken()) { setError("Log in to view your account."); return; }
    Promise.all([api<{ user: User }>("/me"), api<{ bookings: Booking[] }>("/bookings")])
      .then(([me, data]) => { setUser(me.user); setBookings(data.bookings); })
      .catch((reason: unknown) => setError(reason instanceof Error ? reason.message : "Unable to load dashboard"));
  }, []);
  async function logout() {
    await api("/auth/logout", { method: "POST" }).catch(() => undefined);
    setAccessToken(null); window.location.href = "/login";
  }
  if (error && !user) return <main className="container min-h-[60vh] py-16"><div className="card p-8"><h1 className="text-2xl font-black">Your Gatherly account</h1><p className="mt-3 text-slate-600">{error}</p><Link href="/login" className="button mt-5">Log in</Link></div></main>;
  return <main className="container min-h-[60vh] py-12">
    <div className="flex flex-wrap items-end justify-between gap-4"><div><p className="font-bold text-violet">YOUR SPACE</p><h1 className="mt-2 text-4xl font-black">{user ? `Hey, ${user.name.split(" ")[0]}.` : "Loading dashboard…"}</h1><p className="mt-2 text-slate-600">Your bookings and plans, all in one place.</p></div><button className="button button-secondary" onClick={logout}>Log out</button></div>
    <div className="mb-4 mt-10 flex items-center justify-between"><h2 className="text-xl font-black">Your bookings</h2><div className="flex gap-4"><Link href="/communities" className="font-bold text-violet">Event communities →</Link>{user?.role === "ATTENDEE" && <Link href="/organizer/apply" className="font-bold text-violet">Become an organizer →</Link>}</div></div>
    {bookings.length ? <div className="space-y-4">{bookings.map((booking) => <article key={booking.id} className="card flex flex-wrap items-center justify-between gap-5 p-5">
      <div><p className="text-sm text-slate-500">{new Date(booking.event.startsAt).toLocaleString()} · {booking.event.venue.city}</p><h3 className="mt-1 text-lg font-bold">{booking.event.title}</h3><p className="mt-1 text-sm text-slate-600">{booking.status} · ₹{booking.totalAmount / 100}</p></div>
      <div className="flex flex-wrap gap-3">{booking.tickets.map((ticket) => <div key={ticket.code} className="rounded-xl border border-slate-200 p-3 text-center">
        <QRCodeSVG value={ticket.code} size={112} level="M" includeMargin />
        <p className="mt-1 font-mono text-[10px]">{ticket.code.slice(0, 10)}…</p>
        <p className="text-xs text-slate-500">{ticket.checkedInAt ? "Checked in" : "Valid ticket"}</p>
        <button className="no-print mt-2 text-xs font-bold text-violet" onClick={() => window.print()}>Print / Save PDF</button>
      </div>)}</div>
    </article>)}</div> : <div className="card p-8 text-center text-slate-600">No bookings yet. <Link href="/events" className="font-bold text-violet">Discover an event →</Link></div>}
  </main>;
}
