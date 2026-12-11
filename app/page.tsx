"use client";
import { useQuery } from "convex/react";
import { SignInButton, SignedIn, SignedOut } from "@clerk/nextjs";
import Link from "next/link";
import { api } from "@/convex/_generated/api";

/**
 * Public landing page. Uses the public Convex query that returns tool
 * name + category ONLY — no owner details ever reach anonymous visitors.
 */
export default function HomePage() {
  const tools = useQuery(api.tools.listPublic);
  return (
    <section className="hero">
      <h1>LendLoop</h1>
      <p className="muted" style={{ fontSize: 20 }}>
        Borrow what you need. Lend what you don&apos;t.
      </p>
      <p>
        <SignedOut>
          <SignInButton mode="modal">
            <button className="btn">Sign in to lend or borrow</button>
          </SignInButton>
        </SignedOut>
        <SignedIn>
          <Link href="/dashboard"><button className="btn">Go to your dashboard</button></Link>
        </SignedIn>
      </p>
      <h2>Available in the neighborhood</h2>
      {tools === undefined && <p className="muted">Loading tools…</p>}
      {tools?.length === 0 && <p className="muted">No tools listed yet — be the first to lend one.</p>}
      <div className="grid">
        {tools?.map((tool: any, i: number) => (
          <div className="card" key={`${tool.name}-${i}`}>
            <strong>{tool.name}</strong>
            <div style={{ marginTop: 8 }}><span className="badge">{tool.category}</span></div>
          </div>
        ))}
      </div>
      <p className="muted" style={{ marginTop: 24 }}>
        Owner details are only visible to signed-in neighbors.
      </p>
    </section>
  );
}
