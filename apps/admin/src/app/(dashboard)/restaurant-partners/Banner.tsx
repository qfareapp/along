"use client";
import { useState } from "react";
import Image from "next/image";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { api, json } from "@/lib/api";
type Banner = { headline: string; updatedAt: string } | null;
/** Wide image strip shown above the "restaurant events to join" card in the app's Social tab. */
export function SocialBanner() {
  const client = useQueryClient();
  const banner = useQuery({ queryKey: ["experience-banner"], queryFn: () => api<Banner>("/experiences/banner") });
  const [file, setFile] = useState<File | null>(null), [headline, setHeadline] = useState(""), [reason, setReason] = useState("");
  const [message, setMessage] = useState(""), [busy, setBusy] = useState(false);
  async function run(fn: () => Promise<void>) {
    if (busy) return;
    setBusy(true); setMessage("");
    try { await fn(); setFile(null); setReason(""); await client.invalidateQueries({ queryKey: ["experience-banner"] }); }
    catch (e) { setMessage(e instanceof Error ? e.message : "Please try again."); }
    finally { setBusy(false); }
  }
  const current = banner.data;
  return <section className="panel space-y-4 p-5">
    <div><h2 className="text-lg font-bold">Social page banner</h2><p className="mt-1 text-sm">A narrow landscape strip behind the &quot;events to join&quot; card in the app&apos;s Social tab. Use a wide image (3:1, for example 1200 x 400); other shapes are cropped to the centre. JPEG, PNG or WebP, up to 10 MB.</p></div>
    {message && <p role="status" className="rounded-xl bg-secondary p-3 text-sm">{message}</p>}
    {banner.error && <p role="alert">{banner.error.message}</p>}
    {current ? <Image unoptimized alt="Current Social page banner" width={600} height={200} className="aspect-[3/1] w-full max-w-xl rounded-xl object-cover" src={`/api/admin/experiences/banner/image?v=${encodeURIComponent(current.updatedAt)}`} /> : <p className="text-sm">No banner set. The app shows its default gradient.</p>}
    <form className="grid gap-4 md:grid-cols-2" onSubmit={e => { e.preventDefault(); void run(async () => { const form = new FormData(); if (file) form.append("file", file); form.append("headline", headline || current?.headline || ""); form.append("reason", reason); await api("/experiences/banner", { method: "POST", body: form }); setMessage("Banner updated. It appears in the app within a minute."); }); }}>
      <label className="text-sm">New banner image<input className="field mt-1" type="file" accept="image/jpeg,image/png,image/webp" onChange={e => setFile(e.target.files?.[0] ?? null)} /></label>
      <label className="text-sm">Headline on the strip (optional)<input className="field mt-1" maxLength={80} placeholder={current?.headline || "Shared experiences"} value={headline} onChange={e => setHeadline(e.target.value)} /></label>
      <label className="text-sm md:col-span-2">Reason for audit record<input className="field mt-1" required minLength={10} maxLength={1500} value={reason} onChange={e => setReason(e.target.value)} /></label>
      <div className="flex flex-wrap gap-3 md:col-span-2"><button disabled={busy || (!file && !current) || reason.trim().length < 10} className="rounded-xl bg-primary px-5 py-3 font-semibold text-white disabled:opacity-50">{file ? "Upload banner" : "Save headline"}</button>
      {current && <button type="button" disabled={busy || reason.trim().length < 10} className="rounded-xl border px-5 py-3 disabled:opacity-50" onClick={() => void run(async () => { await api("/experiences/banner/remove", { method: "POST", body: json({ reason }) }); setMessage("Banner removed."); })}>Remove banner</button>}</div>
    </form>
  </section>;
}
