import { before, after, test } from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import express, { type ErrorRequestHandler } from "express";
import mongoose from "mongoose";
import request from "supertest";
import { MongoMemoryReplSet } from "mongodb-memory-server";

process.env.NODE_ENV = "test";
process.env.ADMIN_AUTH_MODE = "env";
process.env.ADMIN_EMAIL_PASSWORD_ENABLED = "false";
process.env.ADMIN_EMAIL = "otp-admin@example.test";
process.env.ADMIN_PASSWORD = "Legacy-password-123";
process.env.ADMIN_ORIGIN = "http://localhost:3000";
process.env.JWT_SECRET = crypto.randomBytes(48).toString("hex");
process.env.ADMIN_ENCRYPTION_KEY = crypto.randomBytes(32).toString("hex");
const { createApp } = await import("../app.js");
const { adminEmailPasswordRouter } = await import("./email-password.js");
const { AdminEmailCredential, AdminEmailPasswordChallenge, AdminSession, AuditLog } = await import("./models.js");
const { User } = await import("../models.js");
const { config } = await import("../config.js");
let db: MongoMemoryReplSet;
let sent: { email: string; code: string }[] = [];
const api = createApp();
const origin = "http://localhost:3000";
const email = "otp-admin@example.test";
const pw = "A-unique-admin-password-2026";
const recoveryApp = () => {
 const app = express(); app.use(express.json());
 app.use("/auth/email-password", adminEmailPasswordRouter(async (address, code) => { sent.push({email:address,code}); }));
 const error: ErrorRequestHandler = (err, _req, res, _next) => { res.status((err as {status?:number}).status ?? 400).json({ error: { message: err.message } }); };
 app.use(error); return app;
};
const send = (path:string, body:unknown) => request(recoveryApp()).post(`/auth/email-password/${path}`).set("Origin",origin).send(body);
before(async()=> {
 db=await MongoMemoryReplSet.create({replSet:{count:1}}); await mongoose.connect(db.getUri());
 await Promise.all([User.init(),AdminEmailCredential.init(),AdminEmailPasswordChallenge.init()]);
}, {timeout:180000});
after(async()=>{await mongoose.disconnect(); if(db)await db.stop();});
test("setup is opt-in, preserves old login until enabled, and requires a trusted origin",async()=>{
 assert.equal((await send("request",{email})).status,503);
 const old=await request(api).post("/api/v1/admin/auth/login").set("Origin",origin).send({email,password:config.ADMIN_PASSWORD});
 assert.equal(old.status,200,JSON.stringify(old.body));
 config.ADMIN_EMAIL_PASSWORD_ENABLED=true;
 assert.equal((await request(api).post("/api/v1/admin/auth/login").set("Origin",origin).send({email,password:config.ADMIN_PASSWORD})).status,401);
 assert.equal((await request(recoveryApp()).post("/auth/email-password/request").set("Origin","https://attacker.example").send({email})).status,403);
 assert.equal((await send("request",{email:"other@example.test"})).status,200);
 assert.equal(sent.length,0);
});
test("configured address receives a limited single-use code and sets a strong password",async()=>{
 assert.equal((await send("request",{email})).status,200); assert.equal(sent.length,1);
 assert.equal(sent[0].email,email); assert.match(sent[0].code,/^\d{8}$/);
 assert.equal((await send("request",{email})).status,429);
 assert.equal((await send("reset",{email,code:sent[0].code,password:"short"})).status,400);
 const wrong=sent[0].code === "00000000" ? "00000001" : "00000000";
 assert.equal((await send("reset",{email,code:wrong,password:pw})).status,400);
 const response=await send("reset",{email,code:sent[0].code,password:pw});
 assert.equal(response.status,200,JSON.stringify(response.body));
 const credential=await AdminEmailCredential.findOne({email}).select("+passwordHash").lean();
 assert.ok(credential); assert.notEqual(credential.passwordHash,pw);
 assert.equal((await send("reset",{email,code:sent[0].code,password:pw})).status,400);
 assert.equal((await request(api).post("/api/v1/admin/auth/login").set("Origin",origin).send({email,password:pw})).status,200);
 assert.equal((await request(api).post("/api/v1/admin/auth/login").set("Origin",origin).send({email,password:config.ADMIN_PASSWORD})).status,401);
 assert.equal(await AuditLog.countDocuments({action:"admin.email_password_set"}),1);
});
test("disabling email setup does not restore the old environment password",async()=>{
 config.ADMIN_EMAIL_PASSWORD_ENABLED=false;
 assert.equal((await send("request",{email})).status,503);
 assert.equal((await request(api).post("/api/v1/admin/auth/login").set("Origin",origin).send({email,password:pw})).status,200);
 assert.equal((await request(api).post("/api/v1/admin/auth/login").set("Origin",origin).send({email,password:config.ADMIN_PASSWORD})).status,401);
 config.ADMIN_EMAIL_PASSWORD_ENABLED=true;
});
test("expired codes, excessive incorrect attempts and replay are rejected",async()=>{
 await AdminEmailPasswordChallenge.deleteMany({}); sent=[];
 assert.equal((await send("request",{email})).status,200); const code=sent[0].code;
 await AdminEmailPasswordChallenge.updateOne({email},{$set:{expiresAt:new Date(Date.now()-1000)}});
 assert.equal((await send("reset",{email,code,password:pw})).status,400);
 await AdminEmailPasswordChallenge.deleteMany({}); sent=[];
 assert.equal((await send("request",{email})).status,200); const good=sent[0].code; const bad=good === "11111111" ? "22222222" : "11111111";
 for(let i=0;i<5;i++)assert.equal((await send("reset",{email,code:bad,password:pw})).status,400);
 assert.equal((await send("reset",{email,code:good,password:pw})).status,400);
});
test("an existing member account is never promoted to administrator",async()=>{
 const original=config.ADMIN_EMAIL; config.ADMIN_EMAIL="member@example.test"; sent=[];
 await User.create({name:"Member",email:config.ADMIN_EMAIL,passwordHash:"unused",birthDate:"1990-01-01",status:"active"});
 assert.equal((await send("request",{email:config.ADMIN_EMAIL})).status,200);
 const response=await send("reset",{email:config.ADMIN_EMAIL,code:sent[0].code,password:pw});
 assert.equal(response.status,409);
 assert.equal((await User.findOne({email:config.ADMIN_EMAIL}))?.adminRole,null);
 assert.equal(await AdminEmailCredential.countDocuments({email:config.ADMIN_EMAIL}),0);
 config.ADMIN_EMAIL=original;
});
test("a password reset revokes sessions and only one concurrent use succeeds",async()=>{
 await AdminEmailPasswordChallenge.deleteMany({}); sent=[];
 const agent=request.agent(api); const login=await agent.post("/api/v1/admin/auth/login").set("Origin",origin).send({email,password:pw}); assert.equal(login.status,200);
 assert.equal((await send("request",{email})).status,200); const code=sent[0].code;
 const newPassword="Another-unique-admin-password-2026";
 const results=await Promise.all([send("reset",{email,code,password:newPassword}),send("reset",{email,code,password:newPassword})]);
 assert.deepEqual(results.map(r=>r.status).sort(),[200,400]);
 assert.equal((await agent.get("/api/v1/admin/auth/me")).status,401);
 assert.equal((await request(api).post("/api/v1/admin/auth/login").set("Origin",origin).send({email,password:newPassword})).status,200);
 assert.ok(await AdminSession.countDocuments({revokedAt:{$ne:null}}));
});

test("verified configured address can create a new dedicated admin without promoting another user",async()=>{
 const original=config.ADMIN_EMAIL; config.ADMIN_EMAIL="new-admin@example.test"; sent=[];
 const email=config.ADMIN_EMAIL; const password="Newly-created-admin-password-2026";
 assert.equal((await send("request",{email})).status,200);
 assert.equal((await send("reset",{email,code:sent[0].code,password})).status,200);
 const user=await User.findOne({email}).lean(); assert.equal(user?.adminRole,"super-admin");
 assert.equal((await request(api).post("/api/v1/admin/auth/login").set("Origin",origin).send({email,password})).status,200);
 await User.deleteOne({email});
 const deletedLogin=await request(api).post("/api/v1/admin/auth/login").set("Origin",origin).send({email,password});
 assert.equal(deletedLogin.status,401); assert.equal(await User.countDocuments({email}),0);
 config.ADMIN_EMAIL=original;
});
test("email requests have a persistent five-per-hour quota",async()=>{
 const original=config.ADMIN_EMAIL; config.ADMIN_EMAIL="quota-admin@example.test"; sent=[];
 const email=config.ADMIN_EMAIL;
 for(let i=0;i<5;i++) {
   const result=await send("request",{email}); assert.equal(result.status,200,JSON.stringify(result.body));
   await AdminEmailPasswordChallenge.updateOne({email},{$set:{requestedAt:new Date(Date.now()-61000)}});
 }
 assert.equal((await send("request",{email})).status,429); assert.equal(sent.length,5);
 config.ADMIN_EMAIL=original;
});

test("a replacement admin can be enrolled without disabling the existing administrator",async()=>{
 const oldEmail=config.ADMIN_EMAIL, oldTarget=config.ADMIN_EMAIL_PASSWORD_TARGET;
 config.ADMIN_EMAIL="current-admin@example.test"; config.ADMIN_EMAIL_PASSWORD_TARGET="replacement@example.test"; sent=[];
 const current=await request(api).post("/api/v1/admin/auth/login").set("Origin",origin).send({email:config.ADMIN_EMAIL,password:config.ADMIN_PASSWORD});
 assert.equal(current.status,200,JSON.stringify(current.body));
 const replacement=config.ADMIN_EMAIL_PASSWORD_TARGET;
 assert.equal((await send("request",{email:replacement})).status,200);
 assert.equal((await send("reset",{email:replacement,code:sent[0].code,password:pw})).status,200);
 assert.equal((await request(api).post("/api/v1/admin/auth/login").set("Origin",origin).send({email:config.ADMIN_EMAIL,password:config.ADMIN_PASSWORD})).status,200);
 config.ADMIN_EMAIL=replacement;
 assert.equal((await request(api).post("/api/v1/admin/auth/login").set("Origin",origin).send({email:replacement,password:pw})).status,200);
 assert.equal((await request(api).post("/api/v1/admin/auth/login").set("Origin",origin).send({email:replacement,password:config.ADMIN_PASSWORD})).status,401);
 config.ADMIN_EMAIL=oldEmail; config.ADMIN_EMAIL_PASSWORD_TARGET=oldTarget;
});

test("delivery failure does not leave an active usable code",async()=>{
 const original=config.ADMIN_EMAIL; config.ADMIN_EMAIL="undelivered@example.test";
 const app=express(); app.use(express.json());
 app.use("/auth/email-password",adminEmailPasswordRouter(async()=>{throw new Error("SMTP failed");}));
 const handle: ErrorRequestHandler=(err,_req,res,_next)=>{res.status((err as {status?:number}).status??400).json({error:{message:err.message}});}; app.use(handle);
 const response=await request(app).post("/auth/email-password/request").set("Origin",origin).send({email:config.ADMIN_EMAIL});
 assert.equal(response.status,503);
 const challenge=await AdminEmailPasswordChallenge.findOne({email:config.ADMIN_EMAIL}).lean();
 assert.ok(challenge); assert.ok(challenge.expiresAt <= new Date());
 config.ADMIN_EMAIL=original;
});
