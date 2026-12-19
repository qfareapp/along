"use client";
import { useState, type FormEvent } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { api, json } from "@/lib/api";
const fields = [["fixedPaise","Default fixed fee (paise)"],["viewsRatePerThousandPaise","Rate per 1,000 views (paise)"],["clickRatePaise","Rate per visitor (paise)"],["viewsCapPaise","Views cap (paise)"],["clickCapPaise","Click cap (paise)"],["totalCapPaise","Total cap (paise)"],["measurementDays","Measurement period (days)"],["linkValidityDays","Link validity (days)"],["deduplicationHours","Deduplication window (hours)"],["trafficRetentionDays","Traffic retention (days)"],["defaultBudgetPaise","Default budget (paise)"]] as const;
type Settings=Record<(typeof fields)[number][0],number>;
export function MarketingSettings() {
 const client=useQueryClient(),[busy,setBusy]=useState(false),[error,setError]=useState(""),[saved,setSaved]=useState(false);
 const query=useQuery({queryKey:["marketing","settings"],queryFn:()=>api<Settings>("/marketing/settings")});
 async function submit(e:FormEvent<HTMLFormElement>){e.preventDefault();const f=new FormData(e.currentTarget);setBusy(true);setError("");setSaved(false);try{const body=Object.fromEntries(fields.map(([key])=>[key,Number(f.get(key))]));await api("/marketing/settings",{method:"PATCH",body:json({...body,reason:String(f.get("reason")??"")})});await client.invalidateQueries({queryKey:["marketing","settings"]});setSaved(true);}catch(err){setError(err instanceof Error?err.message:"Could not save settings.");}finally{setBusy(false);}}
 return <div className="space-y-3"><p className="rounded-xl bg-amber-50 p-3">These defaults are stored for future use. Tracking and payout workflows are not active.</p>{query.error&&<p role="alert">{query.error.message}</p>}{error&&<p role="alert">{error}</p>}{saved&&<p role="status">Settings saved.</p>}{query.data&&<form className="panel grid gap-4 p-5 md:grid-cols-2" onSubmit={e=>void submit(e)}>{fields.map(([key,label])=><label key={key}>{label}<input className="field mt-1 w-full" name={key} type="number" min="0" defaultValue={query.data[key]} required/></label>)}<label>Reason for change<input className="field mt-1 w-full" name="reason" minLength={10} required/></label><button disabled={busy} className="rounded-xl bg-primary p-3 text-white">Save settings</button></form>}</div>;
}
