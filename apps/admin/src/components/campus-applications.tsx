"use client";
import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { Button } from "./ui/button";

type Application = { _id: string; campusName: string; campusType: string; city: string; estimatedJoinees: number; ambassadorName: string; instagram: string; notes?: string; createdAt: string; applicant: { name: string; email: string; status: string } | null };

export function CampusApplications() {
  const client = useQueryClient();
  const query = useQuery({ queryKey: ["campus-applications"], queryFn: () => api<Application[]>("/communities/campus-applications") });
  const [selected, setSelected] = useState<Application | null>(null);
  const [slug, setSlug] = useState("");
  const [description, setDescription] = useState("");
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  function review(item: Application) {
    setSelected(item); setError(""); setReason("");
    setSlug(item.campusName.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60));
    setDescription(`Connect with people from ${item.campusName} and make plans together.`);
  }
  async function decide(decision: "approve" | "reject") {
    if (!selected || busy) return;
    setBusy(true); setError("");
    try {
      await api(`/communities/campus-applications/${selected._id}/review`, { method: "POST", body: JSON.stringify({ decision, reason, ...(decision === "approve" ? { slug, description } : {}) }) });
      setSelected(null);
      await Promise.all([client.invalidateQueries({ queryKey: ["campus-applications"] }), client.invalidateQueries({ queryKey: ["admin-communities"] })]);
    } catch (e) { setError(e instanceof Error ? e.message : "Could not review the application."); }
    finally { setBusy(false); }
  }
  return <section className="space-y-3 rounded-2xl border bg-white p-5">
    <h2 className="text-lg font-semibold">Campus ambassador applications</h2>
    <p className="text-sm text-muted-foreground">Verify the applicant and campus before approving. Approval creates the campus community and gives the applicant moderator access to that community.</p>
    {query.isPending && <p>Loading applications…</p>}
    {query.error && <p role="alert">Could not load applications. <button className="underline" onClick={() => void query.refetch()}>Try again</button></p>}
    {query.data?.length === 0 && <p>No applications awaiting review.</p>}
    {query.data?.map(item => <div key={item._id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border p-3"><div><p className="font-semibold">{item.campusName} · {item.city}</p><p className="text-sm">{item.ambassadorName} · {item.campusType.replace(/_/g, " ")} · {item.estimatedJoinees} estimated members</p></div><Button variant="outline" onClick={() => review(item)}>Review</Button></div>)}
    {selected && <div className="space-y-3 rounded-xl border p-4"><h3 className="font-semibold">Review {selected.campusName}</h3>
      <p>{selected.ambassadorName} · {selected.applicant?.email ?? "Account unavailable"} · {selected.applicant?.status ?? "unknown status"}</p>
      <p>Instagram: <a className="text-primary underline" href={`https://www.instagram.com/${encodeURIComponent(selected.instagram)}/`} target="_blank" rel="noopener noreferrer">@{selected.instagram}</a></p>
      {selected.notes && <p>{selected.notes}</p>}
      <label className="block text-sm">Community short link<input className="mt-1 w-full rounded-xl border p-3" value={slug} onChange={e => setSlug(e.target.value)} /></label>
      <label className="block text-sm">Community description<textarea className="mt-1 w-full rounded-xl border p-3" value={description} maxLength={1000} onChange={e => setDescription(e.target.value)} /></label>
      <label className="block text-sm">Reason for decision<input className="mt-1 w-full rounded-xl border p-3" value={reason} maxLength={1500} onChange={e => setReason(e.target.value)} /></label>
      {error && <p role="alert" className="text-red-800">{error}</p>}
      <div className="flex flex-wrap gap-2"><Button disabled={busy || reason.trim().length < 10 || !/^[a-z0-9-]{3,60}$/.test(slug) || description.trim().length < 10} onClick={() => void decide("approve")}>Approve and create community</Button><Button variant="outline" disabled={busy || reason.trim().length < 10} onClick={() => void decide("reject")}>Reject</Button><Button variant="outline" onClick={() => setSelected(null)}>Cancel</Button></div>
    </div>}
  </section>;
}
