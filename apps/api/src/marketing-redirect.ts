import { Router } from "express";
import mongoose from "mongoose";
import { rateLimit } from "express-rate-limit";
import { runtimeStatus } from "./runtime-status.js";
import { MarketingLink, MarketingClick, MarketingSettings } from "./admin/marketing-models.js";

const website = "https://stayalong.in/";
const android = "https://play.google.com/store/apps/details?id=com.qfareapp.along";
const ios = "https://apps.apple.com/app/id6842304281";
export function classifyMarketingRequest(ua: string) {
 const s = ua.slice(0, 512).toLowerCase();
 const bot = !s || /bot|crawler|spider|preview|facebookexternalhit|facebot|whatsapp\/|telegrambot|curl|wget|headless|slackbot|discordbot|linkedinbot|twitterbot|pinterest/.test(s);
 const device = /ipad|iphone|ipod/.test(s) || (/macintosh/.test(s) && /mobile/.test(s)) ? "ios" : /android/.test(s) ? "android" : "desktop";
 const browser = /edg\//.test(s) ? "edge" : /firefox\//.test(s) ? "firefox" : /chrome\//.test(s) ? "chrome" : /safari\//.test(s) ? "safari" : "other";
 return { bot, device, browser };
}
export function marketingRedirectRouter() {
 const router = Router();
 const limiter = rateLimit({ windowMs: 60000, limit: 120, standardHeaders: "draft-8", legacyHeaders: false, handler: (_req,res)=>res.redirect(302,website) });
 router.get("/r/:token", limiter, async (req,res) => {
  res.set("Cache-Control","no-store"); res.set("Referrer-Policy","no-referrer");
  const token = req.params.token;
  if (typeof token !== "string" || !/^[a-z0-9-]{3,96}$/.test(token) || mongoose.connection.readyState !== 1 || runtimeStatus.initialization === "initializing") { res.redirect(302,website); return; }
  try {
   const link=await MarketingLink.findOne({token,active:true,$or:[{expiresAt:null},{expiresAt:{$gt:new Date()}}]}).populate("collaboration","status").populate("creator","status").populate("campaign","status startsAt endsAt").lean().maxTimeMS(1500);
   const collaboration=link?.collaboration as unknown as {status:string}|null, creator=link?.creator as unknown as {status:string}|null, campaign=link?.campaign as unknown as {status:string;startsAt:Date;endsAt:Date}|null;
   if(!link || !collaboration || !creator || !campaign || !["confirmed","tracking_link_generated","content_awaited","content_submitted","content_approved","campaign_live","under_evaluation"].includes(collaboration.status) || creator.status!=="active" || campaign.status!=="active" || campaign.startsAt>new Date() || campaign.endsAt<=new Date()) {res.redirect(302,website);return;}
   const {device,browser,bot}=classifyMarketingRequest(req.get("user-agent")??"");
   const destination=device==="android"?android:device==="ios"?ios:website;
   if (req.method === "HEAD") { res.redirect(302, destination); return; }
   let referrerHost="";try {const ref=new URL(req.get("referer")??""); if(ref.protocol==="https:"||ref.protocol==="http:") referrerHost=ref.hostname.slice(0,253);} catch { /* no referrer */ }
   const settings=await MarketingSettings.findOne({key:"default"}).select("trafficRetentionDays").lean().maxTimeMS(800).catch(()=>null);
   const retention=Math.max(1,Math.min(365,settings?.trafficRetentionDays??90));
   await Promise.race([MarketingClick.create({link:link._id,collaboration:collaboration && link.collaboration,creator:link.creator,campaign:link.campaign,placement:link.placement,device,browser,bot,referrerHost,destination:device,expiresAt:new Date(Date.now()+retention*86400000)}).catch(()=>null),new Promise(resolve=>setTimeout(resolve,500))]);
   res.redirect(302,destination);
  } catch { res.redirect(302,website); }
 });
 return router;
}
