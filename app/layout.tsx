import "./globals.css";
import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = {
  title: "Hub jmcmg",
  description: "Tous mes repos GitHub + sessions Claude (cowork web + CLI local)",
};

const NAV = [
  { href: "/", label: "Vue d'ensemble" },
  { href: "/sessions", label: "Sessions Claude" },
  { href: "/repos", label: "Repos" },
  { href: "/projects", label: "Projets" },
];

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="fr">
      <body className="min-h-screen">
        <header className="border-b border-neutral-800 bg-neutral-950">
          <div className="mx-auto flex max-w-6xl items-center gap-6 px-6 py-4">
            <Link href="/" className="font-mono text-sm font-bold tracking-tight">
              hub.jmcmg
            </Link>
            <nav className="flex gap-4 text-sm">
              {NAV.map((n) => (
                <Link
                  key={n.href}
                  href={n.href}
                  className="text-neutral-400 hover:text-white"
                >
                  {n.label}
                </Link>
              ))}
            </nav>
          </div>
        </header>
        <main className="mx-auto max-w-6xl px-6 py-8">{children}</main>
      </body>
    </html>
  );
}
