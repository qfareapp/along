"use client";
import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { api, json } from "@/lib/api";

type Application = { _id: string; name: string; instagram: string; email: string; city: string; category: string; message: string; status: string; termsVersion: string; termsAcceptedAt: string; createdAt: string; reviewReason?: string };
export function CreatorApplications() {
 const client = useQueryClient();
 const [busy, setBusy] = useState("");
 const [error, setError] = useState("");
 const [notice, setNotice] = useState("");
 const applications = useQuery({ queryKey: ["marketing", "applications"], queryFn: () => api<Application[]>("/marketing/applications") });
 async function decide(id: string, decision: "accepted" | "rejected") {
   const reason = window.prompt(`Reason for ${decision === "accepted" ? "accepting" : "rejecting"} this application (at least 10 characters):`);
   if (!reason || reason.trim().length < 10) return;
   setBusy(id); setError(""); setNotice("");
   try { await api(`/marketing/applications/${id}/decision`, { method: "POST", body: json({ decision, reason: reason.trim() }) }); await client.invalidateQueries({ queryKey: ["marketing"] }); setNotice(decision === "accepted" ? "Application accepted. The creator was added or linked in Influencers; check its status and agree campaign terms separately." : "Application rejected."); }
   catch (err) { setError(err instanceof Error ? err.message : "Could not review application."); } finally { setBusy(""); }
 }
 if (applications.isPending) return <p>Loading applications...</p>;
 if (applications.error) return <p role="alert">Could not load creator applications. Refresh and try again.</p>;
 return <section className="panel space-y-4 p-5"><h2 className="text-lg font-bold">Creator applications</h2><p>Acceptance adds or links the influencer record. Contact the creator and agree campaign terms separately; this does not send a notification.</p>{error && <p role="alert">{error}</p>}{notice && <p role="status">{notice}</p>}{!applications.data?.length && <p>No applications yet.</p>}{applications.data?.map(a => <article key={a._id} className="space-y-2 border-t py-4"><div className="flex flex-wrap justify-between gap-2"><h3 className="font-bold">{a.name} - <a className="text-primary underline" href={`https://www.instagram.com/${encodeURIComponent(a.instagram)}/`} target="_blank" rel="noopener noreferrer">@{a.instagram}</a></h3><span className="capitalize">{a.status}</span></div><p>{a.email} | {a.city} | {a.category}</p>{a.message && <p className="whitespace-pre-wrap">{a.message}</p>}<p className="text-sm">Submitted {new Date(a.createdAt).toLocaleString()} | Accepted terms {a.termsVersion} on {new Date(a.termsAcceptedAt).toLocaleString()}</p>{a.reviewReason && <p className="text-sm">Review reason: {a.reviewReason}</p>}{a.status === "pending" && <div className="flex gap-3"><button disabled={!!busy} onClick={() => void decide(a._id, "accepted")} className="rounded-xl bg-primary px-4 py-2 text-white">Accept</button><button disabled={!!busy} onClick={() => void decide(a._id, "rejected")} className="rounded-xl border px-4 py-2">Reject</button></div>}</article>)}<p className="text-sm">Showing the latest 200 applications.</p></section>;
}
