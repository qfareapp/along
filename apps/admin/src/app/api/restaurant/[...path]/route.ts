import { NextRequest, NextResponse } from "next/server";

export const dynamic = "force-dynamic";
const getPaths = [/^business\/(me|config)$/, /^business\/restaurants\/[a-f\d]{24}\/(profile|experiences)$/i, /^business\/restaurants\/[a-f\d]{24}\/branches\/[a-f\d]{24}\/media(?:\/[a-f\d]{24})?$/i, /^experience-redemptions\/staff\/(access|bookings|requests)$/, /^experience-redemptions\/staff\/requests\/[a-f\d]{24}$/i];
const postPaths = [/^business\/activate$/, /^business\/restaurants\/[a-f\d]{24}\/(branches|profile\/submit|experiences)$/i, /^business\/restaurants\/[a-f\d]{24}\/experiences\/[a-f\d]{24}\/submit$/i, /^business\/restaurants\/[a-f\d]{24}\/branches\/[a-f\d]{24}\/media$/i, /^auth\/otp\/(request|verify)$/, /^auth\/(login|logout)$/, /^experience-redemptions\/staff\/coupon-lookup$/, /^experience-redemptions\/bookings\/[a-f\d]{24}\/confirm$/i, /^experience-redemptions\/coupons\/[a-f\d]{24}\/start$/i, /^experience-redemptions\/[a-f\d]{24}\/fallback\/[a-f\d]{24}\/pin$/i, /^experience-redemptions\/[a-f\d]{24}\/complete$/i];
async function proxy(req: NextRequest, context: { params: Promise<{ path: string[] }> }) {
  const path = (await context.params).path.join("/");
  const allowed = req.method === "GET" ? getPaths : req.method === "PATCH" ? [/^business\/restaurants\/[a-f\d]{24}\/profile$/i, /^business\/restaurants\/[a-f\d]{24}\/experiences\/[a-f\d]{24}\/draft$/i] : postPaths;
  if (!allowed.some((pattern) => pattern.test(path))) return NextResponse.json({ error: { message: "Not found." } }, { status: 404 });
  const headers = new Headers();
  const contentType = req.headers.get("content-type");
  if (contentType) headers.set("content-type", contentType);
  const authorization = req.headers.get("authorization");
  if (authorization) headers.set("authorization", authorization);
  try {
    const upstream = await fetch(`${process.env.ALONG_API_URL ?? "http://127.0.0.1:4000"}/api/v1/${path}`, { method: req.method, headers, body: req.method === "GET" ? undefined : Buffer.from(await req.arrayBuffer()), cache: "no-store", redirect: "manual", signal: AbortSignal.timeout(15000) });
    const isImage = req.method === "GET" && /^business\/restaurants\/[a-f\d]{24}\/branches\/[a-f\d]{24}\/media\/[a-f\d]{24}$/i.test(path) && upstream.headers.get("content-type")?.startsWith("image/");
    if (upstream.status !== 204 && !upstream.headers.get("content-type")?.includes("application/json") && !isImage) throw new Error("Invalid response");
    return new NextResponse(upstream.status === 204 ? null : upstream.body, { status: upstream.status, headers: { "content-type": isImage ? "image/jpeg" : "application/json", "cache-control": "private, no-store" } });
  } catch {
    return NextResponse.json({ error: { message: "Unable to reach the Along service. Please try again." } }, { status: 503, headers: { "cache-control": "no-store" } });
  }
}
export { proxy as GET, proxy as POST, proxy as PATCH };
