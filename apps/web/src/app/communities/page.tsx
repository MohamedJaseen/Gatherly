"use client";

import { FormEvent, useEffect, useRef, useState } from "react";
import { io, Socket } from "socket.io-client";
import { API_URL, api, getAccessToken } from "../../lib/api";

type Community = { id: string; event: { id: string; title: string; startsAt: string }; _count: { members: number; posts: number } };
type Post = { id: string; content: string; createdAt: string; author: { name: string }; comments: Array<{ id: string; content: string; author: { name: string } }> };
type Message = { id: string; content: string; createdAt: string; sender: { id: string; name: string } };

export default function CommunitiesPage() {
  const [communities, setCommunities] = useState<Community[]>([]);
  const [selected, setSelected] = useState("");
  const [posts, setPosts] = useState<Post[]>([]);
  const [content, setContent] = useState("");
  const [message, setMessage] = useState("");
  const [messages, setMessages] = useState<Message[]>([]);
  const [liveReady, setLiveReady] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const socketRef = useRef<Socket | null>(null);
  useEffect(() => {
    if (!getAccessToken()) { setError("Log in to access event communities."); return; }
    const requestedId = new URLSearchParams(window.location.search).get("id");
    const load = async () => {
      if (requestedId) {
        try {
          await api(`/communities/${requestedId}/join`, { method: "POST" });
          setNotice("You joined the event community.");
        } catch (reason) {
          setError(reason instanceof Error ? reason.message : "A confirmed ticket is required to join.");
        }
      }
      const { communities: data } = await api<{ communities: Community[] }>("/communities");
      setCommunities(data);
      if (data[0]) setSelected(requestedId && data.some((community) => community.id === requestedId) ? requestedId : data[0].id);
    };
    void load().catch((reason: unknown) => setError(reason instanceof Error ? reason.message : "Unable to load communities"));
  }, []);
  useEffect(() => {
    if (!selected) return;
    api<{ posts: Post[] }>(`/communities/${selected}/posts`).then(({ posts: data }) => setPosts(data)).catch((reason: unknown) => setError(reason instanceof Error ? reason.message : "Unable to load posts"));
  }, [selected]);
  useEffect(() => {
    const token = getAccessToken();
    if (!selected || !token) return;
    setLiveReady(false);
    setMessages([]);
    api<{ messages: Message[] }>(`/communities/${selected}/messages`)
      .then(({ messages: data }) => setMessages(data))
      .catch((reason: unknown) => setError(reason instanceof Error ? reason.message : "Unable to load messages"));
    const socket = io(new URL(API_URL).origin, { auth: { token } });
    socketRef.current = socket;
    socket.on("connect_error", () => setError("Live messaging could not connect. Refresh the page and try again."));
    socket.on("community:message", (incoming: Message) => {
      setMessages((current) => current.some((item) => item.id === incoming.id) ? current : [...current, incoming]);
    });
    socket.emit("community:join", selected, (result: { ok: boolean }) => {
      setLiveReady(Boolean(result?.ok));
      if (!result?.ok) setError("You must be a community member to open live messages.");
    });
    return () => {
      socket.disconnect();
      socketRef.current = null;
    };
  }, [selected]);
  async function publish(event: FormEvent) {
    event.preventDefault(); setError(""); setNotice("");
    try {
      await api(`/communities/${selected}/posts`, { method: "POST", body: JSON.stringify({ content }) });
      setContent("");
      const result = await api<{ posts: Post[] }>(`/communities/${selected}/posts`);
      setPosts(result.posts); setNotice("Your post was published.");
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Unable to publish post"); }
  }
  function sendMessage(event: FormEvent) {
    event.preventDefault();
    const socket = socketRef.current;
    if (!socket?.connected || !liveReady) { setError("Live chat is not connected yet."); return; }
    socket.emit("community:message", { communityId: selected, content: message }, (result: { ok: boolean }) => {
      if (!result?.ok) setError("Your message could not be sent.");
      else setMessage("");
    });
  }
  return <main className="container min-h-[65vh] py-12">
    <p className="font-bold text-violet">YOUR COMMUNITIES</p><h1 className="mt-2 text-4xl font-black">Keep the good conversations going.</h1>
    {error && <p role="alert" className="mt-6 rounded-xl bg-amber-50 p-4 text-amber-800">{error}</p>}
    {!communities.length ? <div className="card mt-8 p-8 text-slate-600">You haven’t joined an event community yet. Complete a booking, then join from that event’s detail page.</div> : <div className="mt-8 grid gap-6 lg:grid-cols-[280px_1fr]">
      <aside className="card h-fit p-4"><h2 className="mb-3 font-black">Your groups</h2>{communities.map((community) => <button key={community.id} onClick={() => setSelected(community.id)} className={`mb-2 w-full rounded-xl p-3 text-left ${selected === community.id ? "bg-violet/10 text-violet" : "hover:bg-slate-50"}`}><span className="block font-bold">{community.event.title}</span><span className="mt-1 block text-xs text-slate-500">{community._count.members} members · {community._count.posts} posts</span></button>)}</aside>
      <section><form onSubmit={publish} className="card p-4"><textarea className="field" rows={3} maxLength={5000} required placeholder="Share a thought with attendees…" value={content} onChange={(e) => setContent(e.target.value)} /><div className="mt-3 flex items-center justify-between"><span role="status" className="text-sm text-emerald-700">{notice}</span><button className="button">Post to community</button></div></form>
        <div className="mt-5 space-y-4">{posts.map((post) => <article key={post.id} className="card p-5"><p className="font-bold">{post.author.name}<span className="ml-2 text-xs font-normal text-slate-500">{new Date(post.createdAt).toLocaleString()}</span></p><p className="mt-3 whitespace-pre-wrap leading-7 text-slate-700">{post.content}</p>{post.comments.map((comment) => <p key={comment.id} className="mt-3 border-l-2 border-violet/30 pl-3 text-sm text-slate-600"><b>{comment.author.name}:</b> {comment.content}</p>)}</article>)}</div>
        <section className="card mt-8 p-5"><h2 className="text-lg font-black">Live attendee chat</h2><div className="mt-4 max-h-72 space-y-3 overflow-y-auto">{messages.map((item) => <p key={item.id} className="text-sm"><b>{item.sender.name}</b><span className="ml-2 text-xs text-slate-400">{new Date(item.createdAt).toLocaleTimeString()}</span><br />{item.content}</p>)}</div><form className="mt-4 flex gap-2" onSubmit={sendMessage}><input className="field" maxLength={2000} required placeholder="Message the group…" value={message} onChange={(e) => setMessage(e.target.value)} /><button className="button" disabled={!liveReady}>Send</button></form></section>
      </section>
    </div>}
  </main>;
}
