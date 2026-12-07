"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { api, getAccessToken } from "../../../lib/api";

type EventDetails = {
  id: string; title: string; description: string; startsAt: string; endsAt: string;
  category: { name: string }; venue: { name: string; address: string; city: string };
  community?: { id: string } | null;
  ticketTypes: Array<{ id: string; name: string; price: number; capacity: number; sold: number; reserved: number }>;
};

export default function EventDetailsPage({ params }: { params: { id: string } }) {
  const [event, setEvent] = useState<EventDetails | null>(null);
  const [ticketId, setTicketId] = useState("");
  const [quantity, setQuantity] = useState(1);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api<{ event: EventDetails }>(`/events/${encodeURIComponent(params.id)}`)
      .then(({ event: data }) => { setEvent(data); setTicketId(data.ticketTypes[0]?.id ?? ""); })
      .catch((reason: unknown) => setError(reason instanceof Error ? reason.message : "Event could not be loaded"));
  }, [params.id]);

  async function book() {
    setError(""); setMessage("");
    if (!getAccessToken()) { window.location.href = `/login?next=${encodeURIComponent(window.location.pathname)}`; return; }
    setBusy(true);
    try {
      const result = await api<{ booking: { id: string; totalAmount: number }; orderId: string; keyId: string }>("/bookings", {
        method: "POST",
        body: JSON.stringify({ eventId: event?.id, items: [{ ticketTypeId: ticketId, quantity }], idempotencyKey: crypto.randomUUID() })
      });
      if (!result.keyId || !result.orderId) throw new Error("Checkout order was not returned by the payment provider");
      const razorpay = await loadRazorpay();
      const checkout = new razorpay({
        key: result.keyId,
        order_id: result.orderId,
        amount: result.booking.totalAmount,
        currency: "INR",
        name: "Gatherly",
        description: event?.title,
        handler: async (response: { razorpay_order_id: string; razorpay_payment_id: string; razorpay_signature: string }) => {
          try {
            await api("/payments/verify", { method: "POST", body: JSON.stringify(response) });
            setMessage("Payment verified — your booking is confirmed. Find your ticket in My dashboard.");
          } catch (reason) { setError(reason instanceof Error ? reason.message : "Payment verification failed. Check your booking status before retrying."); }
        },
        modal: { ondismiss: () => setMessage("Checkout closed. Your reservation will expire automatically if payment is not completed.") }
      });
      checkout.open();
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Unable to start checkout"); }
    finally { setBusy(false); }
  }

  if (error && !event) return <main className="container py-20"><p role="alert" className="text-red-700">{error}</p><Link className="mt-4 inline-block text-violet" href="/events">← Back to events</Link></main>;
  if (!event) return <main className="container py-20 text-slate-500">Loading event…</main>;
  const selected = event.ticketTypes.find((ticket) => ticket.id === ticketId);
  return <main className="container grid gap-8 py-12 lg:grid-cols-[1fr_360px]">
    <section>
      <div className="flex h-64 items-end rounded-3xl bg-gradient-to-br from-indigo-500 to-violet p-8 text-white"><span className="rounded-full bg-white/20 px-4 py-2 text-sm font-bold">{event.category.name}</span></div>
      <h1 className="mt-8 text-4xl font-black">{event.title}</h1>
      <p className="mt-4 text-slate-600">{new Date(event.startsAt).toLocaleString()} – {new Date(event.endsAt).toLocaleTimeString()} · {event.venue.name}, {event.venue.city}</p>
      <div className="mt-8 whitespace-pre-wrap leading-8 text-slate-700">{event.description}</div>
      <p className="mt-6 text-sm text-slate-500">{event.venue.address}</p>
      {event.community && <Link href={`/communities?id=${event.community.id}`} className="mt-8 inline-flex font-bold text-violet">Join this event’s community →</Link>}
    </section>
    <aside className="card h-fit p-6 lg:sticky lg:top-6">
      <h2 className="text-xl font-black">Get your tickets</h2>
      {!event.ticketTypes.length ? <p className="mt-4 text-slate-600">Tickets are not available right now.</p> : <>
        <label className="mt-5 block text-sm font-bold">Ticket type</label>
        <select className="field mt-2" value={ticketId} onChange={(e) => setTicketId(e.target.value)}>{event.ticketTypes.map((ticket) => <option key={ticket.id} value={ticket.id}>{ticket.name} · ₹{ticket.price / 100} ({Math.max(0, ticket.capacity - ticket.sold - ticket.reserved)} left)</option>)}</select>
        <label className="mt-4 block text-sm font-bold">Quantity</label>
        <input className="field mt-2" type="number" min={1} max={Math.min(10, Math.max(1, (selected?.capacity ?? 1) - (selected?.sold ?? 0) - (selected?.reserved ?? 0)))} value={quantity} onChange={(e) => setQuantity(Number(e.target.value))} />
        <div className="mt-6 flex justify-between border-t border-slate-200 pt-4 font-bold"><span>Total</span><span>₹{((selected?.price ?? 0) * quantity) / 100}</span></div>
        <button disabled={busy || !ticketId || quantity < 1} className="button mt-5 w-full" onClick={book}>{busy ? "Starting checkout…" : "Continue to payment"}</button>
        <p className="mt-3 text-xs leading-5 text-slate-500">Secure checkout via Razorpay. Booking is confirmed only after server-side payment verification.</p>
      </>}
      {error && <p role="alert" className="mt-4 text-sm text-red-700">{error}</p>}
      {message && <p role="status" className="mt-4 text-sm text-emerald-700">{message}</p>}
    </aside>
  </main>;
}

declare global {
  interface Window { Razorpay?: new (options: Record<string, unknown>) => { open: () => void } }
}

function loadRazorpay() {
  return new Promise<NonNullable<Window["Razorpay"]>>((resolve, reject) => {
    if (window.Razorpay) return resolve(window.Razorpay);
    const script = document.createElement("script");
    script.src = "https://checkout.razorpay.com/v1/checkout.js";
    script.onload = () => window.Razorpay ? resolve(window.Razorpay) : reject(new Error("Razorpay checkout did not initialize"));
    script.onerror = () => reject(new Error("Unable to load Razorpay checkout"));
    document.body.appendChild(script);
  });
}
