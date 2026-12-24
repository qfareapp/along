"use client";
import { useState, type FormEvent } from "react";
import Link from "next/link";
import { api, json } from "@/lib/api";
import { Logo } from "@/components/common";
import { Button } from "@/components/ui/button";

export default function EmailPassword() {
 const [email,setEmail]=useState("");
 const [code,setCode]=useState("");
 const [password,setPassword]=useState("");
 const [confirm,setConfirm]=useState("");
 const [requested,setRequested]=useState(false);
 const [done,setDone]=useState(false);
 const [busy,setBusy]=useState(false);
 const [message,setMessage]=useState("");
 const [error,setError]=useState("");
 async function requestCode(e: FormEvent<HTMLFormElement>) {
   e.preventDefault(); setBusy(true); setError(""); setMessage("");
   try { const result=await api<{message:string}>("/auth/email-password/request",{method:"POST",body:json({email})}); setRequested(true); setMessage(result.message); }
   catch(err) { setError(err instanceof Error ? err.message : "Could not send the code."); } finally { setBusy(false); }
 }
 async function reset(e: FormEvent<HTMLFormElement>) {
   e.preventDefault(); setError(""); setMessage("");
   if(password!==confirm) {setError("Passwords do not match."); return;}
   setBusy(true);
   try { await api("/auth/email-password/reset",{method:"POST",body:json({email,code,password})}); setPassword("");setConfirm("");setCode("");setDone(true); }
   catch(err) {setError(err instanceof Error ? err.message : "Could not set password.");} finally {setBusy(false);}
 }
 return <main className="flex min-h-screen items-center justify-center p-6"><div className="panel w-full max-w-md p-8"><Logo/><h1 className="mt-9 text-2xl font-bold">Set your admin password</h1><p className="mt-3 text-sm leading-6 text-muted-foreground">Use the administrator email configured for Along. We will send a one-time code to verify access to that inbox.</p>
 {done ? <p role="status" className="mt-6 rounded-xl bg-[#e9efe8] p-4 text-sm text-primary">Your password is set. If this is a new administrator email, it must be activated by the Along operator before you can sign in.</p> : <>
 <form className="mt-7 space-y-4" onSubmit={e=>void requestCode(e)}><label className="block text-xs font-semibold">Administrator email<input className="field mt-2" type="email" autoComplete="username" value={email} onChange={e=>{setEmail(e.target.value);setRequested(false);setMessage("");}} required maxLength={254}/></label><Button type="submit" className="w-full" disabled={busy}>{busy ? "Please wait..." : requested ? "Send another code" : "Send email code"}</Button></form>
 {requested && <form className="mt-6 space-y-4" onSubmit={e=>void reset(e)}><label className="block text-xs font-semibold">Eight-digit email code<input className="field mt-2" type="text" inputMode="numeric" autoComplete="one-time-code" value={code} onChange={e=>setCode(e.target.value)} required pattern="[0-9]{8}" maxLength={8}/></label><label className="block text-xs font-semibold">New password<input className="field mt-2" type="password" autoComplete="new-password" value={password} onChange={e=>setPassword(e.target.value)} required minLength={16} maxLength={72}/></label><label className="block text-xs font-semibold">Confirm password<input className="field mt-2" type="password" autoComplete="new-password" value={confirm} onChange={e=>setConfirm(e.target.value)} required minLength={16} maxLength={72}/></label><p className="text-xs text-muted-foreground">Use a unique password with at least 16 characters. Existing admin sessions will be signed out.</p><Button type="submit" className="w-full" disabled={busy}>{busy ? "Please wait..." : "Set password"}</Button></form>}
 {message&&<p role="status" className="mt-4 text-sm">{message}</p>}{error&&<p role="alert" className="mt-4 text-sm text-destructive">{error}</p>}</>}
 <Link href="/login" className="mt-6 block text-center text-xs text-primary underline">Back to sign in</Link></div></main>;
}
