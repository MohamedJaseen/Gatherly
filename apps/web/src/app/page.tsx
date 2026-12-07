import Link from "next/link";
import { API_URL } from "../lib/api";

type EventSummary = {
  id: string;
  slug: string;
  title: string;
  description: string;
  startsAt: string;
  bannerUrl?: string | null;
  category: { name: string };
  venue: { city: string };
  ticketTypes: Array<{ price: number }>;
};

async function getEvents(): Promise<EventSummary[]> {
  try {
    const response = await fetch(`${API_URL}/events?limit=3`, { next: { revalidate: 60 } });
    if (!response.ok) return [];
    return (await response.json()).events;
  } catch {
    return [];
  }
}

export default async function HomePage() {
  const events = await getEvents();
  return (
    <main>
      <section className="bg-white">
        <div className="container grid min-h-[510px] items-center gap-10 py-16 md:grid-cols-[1.05fr_.95fr]">
          <div>
            <div className="mb-5 inline-flex rounded-full bg-violet/10 px-4 py-2 text-sm font-bold text-violet">Make room for good plans</div>
            <h1 className="max-w-[620px] text-5xl font-black leading-[1.08] tracking-tight text-ink md:text-6xl">Find your people.<br /><span className="text-violet">Show up together.</span></h1>
            <p className="mt-6 max-w-xl text-lg leading-8 text-slate-600">Discover experiences worth leaving home for — from intimate workshops to the city’s most talked-about gatherings.</p>
            <div className="mt-8 flex flex-wrap gap-3">
              <Link href="/events" className="button">Explore events <span aria-hidden className="ml-2">→</span></Link>
              <Link href="/register" className="button button-secondary">Create your account</Link>
            </div>
            <p className="mt-7 text-sm text-slate-500">Local experiences · Real communities · Easy booking</p>
          </div>
          <div className="relative mx-auto w-full max-w-[500px]">
            <div className="absolute -left-5 top-6 h-48 w-48 rounded-full bg-violet/10 blur-2xl" />
            <div className="relative grid grid-cols-2 gap-3">
              <div className="flex h-56 flex-col justify-between rounded-3xl bg-gradient-to-br from-indigo-500 to-violet p-5 text-white shadow-xl">
                <span className="text-xs font-bold uppercase tracking-widest">This week</span><div><div className="text-3xl font-black">Meet.<br />Make.<br />Repeat.</div><div className="mt-3 text-sm text-white/80">Your next story starts here.</div></div>
              </div>
              <div className="mt-9 flex h-56 flex-col justify-end rounded-3xl bg-gradient-to-br from-orange-300 to-rose-400 p-5 text-white shadow-xl">
                <span className="text-4xl">✦</span><div className="mt-4 text-xl font-black">New places,<br />new faces.</div>
              </div>
              <div className="col-span-2 flex items-center justify-between rounded-2xl border border-slate-200 bg-white p-5 shadow-lg">
                <div><p className="font-bold">Good things happen offline.</p><p className="mt-1 text-sm text-slate-500">Find a gathering that feels like you.</p></div><span className="text-3xl">♡</span>
              </div>
            </div>
          </div>
        </div>
      </section>
      <section className="container py-16">
        <div className="mb-7 flex items-end justify-between"><div><p className="font-bold text-violet">CURATED FOR YOU</p><h2 className="mt-2 text-3xl font-black">Upcoming gatherings</h2></div><Link href="/events" className="text-sm font-bold text-violet">See all events →</Link></div>
        {events.length ? <div className="grid gap-5 md:grid-cols-3">{events.map((event) => <EventCard key={event.id} event={event} />)}</div> : <div className="card p-8 text-center text-slate-600">Connect the API and seed the database to see upcoming events here. <Link className="ml-1 font-bold text-violet" href="/events">Browse events</Link></div>}
      </section>
    </main>
  );
}

function EventCard({ event }: { event: EventSummary }) {
  return <Link href={`/events/${event.slug}`} className="card overflow-hidden transition hover:-translate-y-1 hover:shadow-lg">
    <div className="flex h-40 items-end bg-gradient-to-br from-violet to-indigo-500 p-5 text-white"><span className="rounded-full bg-white/20 px-3 py-1 text-xs font-bold">{event.category.name}</span></div>
    <div className="p-5"><p className="text-sm text-slate-500">{new Date(event.startsAt).toLocaleDateString()} · {event.venue.city}</p><h3 className="mt-2 text-lg font-bold">{event.title}</h3><p className="mt-2 line-clamp-2 text-sm text-slate-600">{event.description}</p><p className="mt-4 font-bold">{event.ticketTypes.length ? `From ₹${Math.min(...event.ticketTypes.map((ticket) => ticket.price)) / 100}` : "Free"}</p></div>
  </Link>;
}
