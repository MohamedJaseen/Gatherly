import type { Metadata } from "next";
import Link from "next/link";
import "./globals.css";

export const metadata: Metadata = {
  title: "Gatherly — Find your people",
  description: "Discover local events and make meaningful connections."
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body>
        <header className="border-b border-slate-200 bg-white">
          <nav className="container flex h-[76px] items-center justify-between">
            <Link href="/" className="text-2xl font-black tracking-tight text-ink">gatherly<span className="text-violet">.</span></Link>
            <div className="flex items-center gap-6 text-sm font-semibold text-slate-600">
              <Link href="/events" className="hover:text-violet">Explore events</Link>
              <Link href="/dashboard" className="hover:text-violet">My dashboard</Link>
              <Link href="/login" className="button !px-4 !py-2.5">Log in</Link>
            </div>
          </nav>
        </header>
        {children}
        <footer className="mt-20 border-t border-slate-200 bg-white py-8 text-center text-sm text-slate-500">Gatherly · Find your people, one event at a time.</footer>
      </body>
    </html>
  );
}
