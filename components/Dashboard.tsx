"use client";
import { useEffect, useState } from "react";
import { useMutation, useQuery } from "convex/react";
import { useUser } from "@clerk/nextjs";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { CATEGORIES, CONDITIONS } from "@/lib/categories";

type Tab = "board" | "mine" | "requests" | "incoming" | "admin";

function ago(ts: number) {
  const days = Math.floor((Date.now() - ts) / 86_400_000);
  return days <= 0 ? "today" : days === 1 ? "1 day ago" : `${days} days ago`;
}

export default function Dashboard() {
  const { user } = useUser();
  const syncUser = useMutation(api.users.syncCurrentUser);
  const me = useQuery(api.users.me);
  const [tab, setTab] = useState<Tab>("board");
  const [error, setError] = useState("");

  // Sync Clerk identity into Convex once; role is assigned server-side.
  useEffect(() => {
    if (user) {
      syncUser({
        displayName: user.fullName ?? user.firstName ?? "Neighbor",
        email: user.primaryEmailAddress?.emailAddress,
      }).catch((e) => setError(String(e)));
    }
  }, [user, syncUser]);

  if (!me) return <p className="muted">Setting up your profile… {error && <span className="error">{error}</span>}</p>;

  const tabs: { id: Tab; label: string }[] = [
    { id: "board", label: "Tool board" },
    { id: "mine", label: "My listings" },
    { id: "requests", label: "My requests" },
    { id: "incoming", label: "Incoming requests" },
    ...(me.role === "admin" ? [{ id: "admin" as Tab, label: "Admin" }] : []),
  ];

  return (
    <section>
      <h1>Hi, {me.displayName}{me.trustedLender ? " ⭐ Trusted Lender" : ""}</h1>
      <div className="tabs">
        {tabs.map((t) => (
          <button key={t.id} className={tab === t.id ? "active" : ""} onClick={() => setTab(t.id)}>
            {t.label}
          </button>
        ))}
      </div>
      {error && <p className="error">{error}</p>}
      {tab === "board" && <Board myId={me._id} onError={setError} />}
      {tab === "mine" && <MyListings onError={setError} />}
      {tab === "requests" && <MyRequests />}
      {tab === "incoming" && <Incoming onError={setError} />}
      {tab === "admin" && me.role === "admin" && <Admin onError={setError} />}
    </section>
  );
}

function Board({ myId, onError }: { myId: Id<"users">; onError: (e: string) => void }) {
  const [category, setCategory] = useState<string>("");
  const tools = useQuery(api.tools.listBoard, category ? { category } : {});
  const request = useMutation(api.requests.create);
  const [dates, setDates] = useState<Record<string, { start: string; end: string }>>({});

  return (
    <div>
      <label>Filter by category
        <select value={category} onChange={(e) => setCategory(e.target.value)}>
          <option value="">All categories</option>
          {CATEGORIES.map((c) => <option key={c}>{c}</option>)}
        </select>
      </label>
      <div className="grid">
        {tools?.map((tool: any) => {
          const d = dates[tool._id] ?? { start: "", end: "" };
          const mine = tool.ownerId === myId;
          return (
            <div className="card" key={tool._id}>
              <strong>{tool.name}</strong>{" "}
              <span className={tool.availability === "Available" ? "badge" : "badge warn"}>{tool.availability}</span>
              <p className="muted">{tool.category} · {tool.condition}<br />
                Owner: {tool.ownerName}{tool.ownerTrusted ? " ⭐" : ""}</p>
              <p>{tool.description}</p>
              {!mine && tool.availability !== "Paused" && (
                <>
                  <label>From<input type="date" value={d.start}
                    onChange={(e) => setDates({ ...dates, [tool._id]: { ...d, start: e.target.value } })} /></label>
                  <label>To<input type="date" value={d.end}
                    onChange={(e) => setDates({ ...dates, [tool._id]: { ...d, end: e.target.value } })} /></label>
                  <button className="btn" disabled={!d.start || !d.end}
                    onClick={() => request({ toolId: tool._id, startDate: d.start, endDate: d.end })
                      .then(() => onError("")).catch((e) => onError(String(e)))}>
                    Request to borrow
                  </button>
                </>
              )}
              {mine && <p className="muted">Your listing</p>}
            </div>
          );
        })}
      </div>
      {tools?.length === 0 && <p className="muted">No tools in this category yet.</p>}
    </div>
  );
}

function MyListings({ onError }: { onError: (e: string) => void }) {
  const listings = useQuery(api.tools.myListings);
  const create = useMutation(api.tools.create);
  const update = useMutation(api.tools.update);
  const remove = useMutation(api.tools.remove);
  const [form, setForm] = useState({ name: "", category: CATEGORIES[0] as string, condition: CONDITIONS[1] as string, description: "" });

  return (
    <div>
      <div className="card" style={{ marginBottom: 20 }}>
        <h3>List a tool</h3>
        <label>Name<input value={form.name} maxLength={80}
          onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="Cordless drill" /></label>
        <label>Category<select value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })}>
          {CATEGORIES.map((c) => <option key={c}>{c}</option>)}</select></label>
        <label>Condition<select value={form.condition} onChange={(e) => setForm({ ...form, condition: e.target.value })}>
          {CONDITIONS.map((c) => <option key={c}>{c}</option>)}</select></label>
        <label>Description<textarea value={form.description} maxLength={500}
          onChange={(e) => setForm({ ...form, description: e.target.value })} /></label>
        <button className="btn" disabled={!form.name.trim()}
          onClick={() => create(form).then(() => { setForm({ ...form, name: "", description: "" }); onError(""); })
            .catch((e) => onError(String(e)))}>List tool</button>
      </div>
      <div className="grid">
        {listings?.map((tool: any) => (
          <div className="card" key={tool._id}>
            <strong>{tool.name}</strong> <span className="badge">{tool.category}</span>
            <p className="muted">{tool.condition}{tool.paused ? " · Paused" : ""}</p>
            <p>{tool.description}</p>
            <div className="row">
              <button className="btn secondary" onClick={() =>
                update({ toolId: tool._id, name: tool.name, category: tool.category,
                  condition: tool.condition, description: tool.description, paused: !tool.paused })
                  .catch((e) => onError(String(e)))}>
                {tool.paused ? "Unpause" : "Pause"}
              </button>
              <button className="btn danger" onClick={() =>
                remove({ toolId: tool._id }).catch((e) => onError(String(e)))}>Delete</button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

function LoanRow({ loan, actions }: { loan: any; actions?: React.ReactNode }) {
  return (
    <div className="card" style={{ marginBottom: 12 }}>
      <strong>{loan.toolName}</strong> <span className="badge">{loan.status}</span>
      <p className="muted">
        {loan.startDate} → {loan.endDate} · Borrower: {loan.borrowerName} · Owner: {loan.ownerName}
        {loan.lastAutomation && (
          <><br />Automation: {loan.lastAutomation.kind.replace("_", " ")} {loan.lastAutomation.status} {ago(loan.lastAutomation.at)}</>
        )}
      </p>
      {actions}
    </div>
  );
}

function MyRequests() {
  const loans = useQuery(api.requests.myRequests);
  if (!loans) return <p className="muted">Loading…</p>;
  if (!loans.length) return <p className="muted">No borrow requests yet. Find a tool on the board.</p>;
  return <div>{loans.map((l: any) => <LoanRow key={l._id} loan={l} />)}</div>;
}

function Incoming({ onError }: { onError: (e: string) => void }) {
  const loans = useQuery(api.requests.incomingRequests);
  const approve = useMutation(api.requests.approve);
  const decline = useMutation(api.requests.decline);
  const markReturned = useMutation(api.requests.markReturned);
  if (!loans) return <p className="muted">Loading…</p>;
  if (!loans.length) return <p className="muted">No one has requested your tools yet.</p>;
  return (
    <div>
      {loans.map((loan: any) => (
        <LoanRow key={loan._id} loan={loan} actions={
          <div className="row">
            {loan.status === "pending" && (<>
              <button className="btn" onClick={() => approve({ loanId: loan._id }).catch((e) => onError(String(e)))}>Approve</button>
              <button className="btn secondary" onClick={() => decline({ loanId: loan._id }).catch((e) => onError(String(e)))}>Decline</button>
            </>)}
            {loan.status === "approved" && (
              <button className="btn" onClick={() => markReturned({ loanId: loan._id }).catch((e) => onError(String(e)))}>
                Mark as returned
              </button>
            )}
          </div>
        } />
      ))}
    </div>
  );
}

function Admin({ onError }: { onError: (e: string) => void }) {
  const loans = useQuery(api.tools.allLoans);
  const users = useQuery(api.users.listUsers);
  const setTrusted = useMutation(api.users.setTrustedLender);
  const removeTool = useMutation(api.tools.remove);
  const board = useQuery(api.tools.listBoard, {});
  return (
    <div>
      <h3>All listings (admin can remove any)</h3>
      <div className="grid">
        {board?.map((tool: any) => (
          <div className="card" key={tool._id}>
            <strong>{tool.name}</strong>
            <p className="muted">{tool.category} · {tool.ownerName} · {tool.availability}</p>
            <button className="btn danger" onClick={() =>
              removeTool({ toolId: tool._id }).catch((e) => onError(String(e)))}>Remove listing</button>
          </div>
        ))}
      </div>
      <h3>Users / Trusted Lenders</h3>
      {users?.map((u: any) => (
        <div className="card" key={u._id} style={{ marginBottom: 10 }}>
          <strong>{u.displayName}</strong> <span className="badge">{u.role}</span>
          {u.trustedLender && <span className="badge">⭐ Trusted Lender</span>}
          <div style={{ marginTop: 8 }}>
            <button className="btn secondary" onClick={() =>
              setTrusted({ userId: u._id, trusted: !u.trustedLender }).catch((e) => onError(String(e)))}>
              {u.trustedLender ? "Remove trusted badge" : "Mark as Trusted Lender"}
            </button>
          </div>
        </div>
      ))}
      <h3>All loans</h3>
      {loans?.map((l: any) => <LoanRow key={l._id} loan={l} />)}
    </div>
  );
}
