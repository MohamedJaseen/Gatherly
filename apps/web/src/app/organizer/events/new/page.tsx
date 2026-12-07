"use client";

import { FormEvent, useEffect, useState } from "react";
import { api, getAccessToken } from "../../../../lib/api";

type Category = { id: string; name: string };
type Venue = { id: string; name: string; city: string };

export default function CreateEventPage() {
  const [categories, setCategories] = useState<Category[]>([]);
  const [venues, setVenues] = useState<Venue[]>([]);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [categoryId, setCategoryId] = useState("");
  const [venueId, setVenueId] = useState("");
  const [startsAt, setStartsAt] = useState("");
  const [endsAt, setEndsAt] = useState("");
  const [ticketName, setTicketName] = useState("General admission");
  const [price, setPrice] = useState("500");
  const [capacity, setCapacity] = useState("100");
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    Promise.all([api<{ categories: Category[] }>("/categories"), api<{ venues: Venue[] }>("/venues")])
      .then(([categoryData, venueData]) => { setCategories(categoryData.categories); setVenues(venueData.venues); setCategoryId(categoryData.categories[0]?.id ?? ""); setVenueId(venueData.venues[0]?.id ?? ""); })
      .catch((reason: unknown) => setError(reason instanceof Error ? reason.message : "Unable to load event options"));
  }, []);

  async function submit(event: FormEvent) {
    event.preventDefault(); setBusy(true); setError(""); setSuccess("");
    if (!getAccessToken()) { setError("Log in with an approved organizer account to submit an event."); setBusy(false); return; }
    try {
      await api("/events", { method: "POST", body: JSON.stringify({
        title, description, categoryId, venueId, startsAt: new Date(startsAt).toISOString(), endsAt: new Date(endsAt).toISOString(),
        ticketTypes: [{ name: ticketName, price: Math.round(Number(price) * 100), capacity: Number(capacity) }]
      }) });
      setSuccess("Event submitted for admin review. It will appear publicly once approved.");
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Unable to submit event"); }
    finally { setBusy(false); }
  }

  return <main className="container min-h-[65vh] max-w-3xl py-12">
    <p className="font-bold text-violet">ORGANIZER STUDIO</p><h1 className="mt-2 text-4xl font-black">Create an event</h1><p className="mt-3 text-slate-600">Submissions go through an admin review before they’re discoverable.</p>
    <form className="card mt-8 space-y-5 p-6 md:p-8" onSubmit={submit}>
      <label className="block text-sm font-bold">Event title<input required minLength={4} maxLength={160} className="field mt-2" value={title} onChange={(e) => setTitle(e.target.value)} /></label>
      <label className="block text-sm font-bold">Description<textarea required minLength={20} maxLength={10000} rows={5} className="field mt-2" value={description} onChange={(e) => setDescription(e.target.value)} /></label>
      <div className="grid gap-4 md:grid-cols-2">
        <label className="block text-sm font-bold">Category<select required className="field mt-2" value={categoryId} onChange={(e) => setCategoryId(e.target.value)}>{categories.map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}</select></label>
        <label className="block text-sm font-bold">Venue<select required className="field mt-2" value={venueId} onChange={(e) => setVenueId(e.target.value)}>{venues.map((venue) => <option key={venue.id} value={venue.id}>{venue.name} · {venue.city}</option>)}</select></label>
      </div>
      <div className="grid gap-4 md:grid-cols-2">
        <label className="block text-sm font-bold">Starts at<input required type="datetime-local" className="field mt-2" value={startsAt} onChange={(e) => setStartsAt(e.target.value)} /></label>
        <label className="block text-sm font-bold">Ends at<input required type="datetime-local" className="field mt-2" value={endsAt} onChange={(e) => setEndsAt(e.target.value)} /></label>
      </div>
      <div className="grid gap-4 md:grid-cols-3">
        <label className="block text-sm font-bold">Ticket category<input required className="field mt-2" value={ticketName} onChange={(e) => setTicketName(e.target.value)} /></label>
        <label className="block text-sm font-bold">Price (₹)<input required type="number" min="0" step="1" className="field mt-2" value={price} onChange={(e) => setPrice(e.target.value)} /></label>
        <label className="block text-sm font-bold">Capacity<input required type="number" min="1" className="field mt-2" value={capacity} onChange={(e) => setCapacity(e.target.value)} /></label>
      </div>
      {error && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-700">{error}</p>}
      {success && <p role="status" className="rounded-lg bg-emerald-50 p-3 text-sm text-emerald-700">{success}</p>}
      <button className="button" disabled={busy || !categories.length || !venues.length}>{busy ? "Submitting…" : "Submit for approval"}</button>
    </form>
  </main>;
}
