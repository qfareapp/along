import { Router } from "express";
import mongoose from "mongoose";
import { z } from "zod";
import type { AuthedRequest } from "./auth.js";
import { Activity, ActivityInterest, Block, Profile, User } from "./models.js";
import { PlanGroup, PlanGroupMember } from "./plan-group-models.js";
import { ExperienceEvent, ExperienceBooking, ExperienceBookingProposal } from "./experience-models.js";
const objectId = z.string().regex(/^[a-f\d]{24}$/i);
const fail = (status:number,message:string) => Object.assign(new Error(message),{status});
export function experienceHangoutsRouter() {
 const router=Router({mergeParams:true});
 router.get("/",async(req:AuthedRequest,res)=>{
  const eventId=objectId.parse(req.params.eventId);
  if(!(await ExperienceEvent.exists({_id:eventId,active:true,reviewStatus:"PUBLISHED",endsAt:{$gt:new Date()},attendees:req.userId}))) throw fail(404,"Join this event to view hangouts.");
  const rows=await Activity.find({experienceEvent:eventId,activityType:"group",status:"active",ownerState:"live",endsAt:{$gt:new Date()}}).select("title description creator startsAt endsAt capacity participants").sort({startsAt:1}).limit(100).lean();
  const blocks=await Block.find({$or:[{user:req.userId},{target:req.userId}]}).select("user target").lean();
  const hidden=new Set(blocks.map(b=>String(b.user)===req.userId?String(b.target):String(b.user)));
  const creators=await User.find({_id:{$in:rows.map(r=>r.creator)},status:"active"}).select("name identityVerified").lean();
  const profiles=await Profile.find({user:{$in:rows.map(r=>r.creator)}}).select("user photos photoMatchedId").lean();
  const memberIds=rows.flatMap(r=>r.participants);
  const memberUsers=new Map((await User.find({_id:{$in:memberIds},status:"active"}).select("name identityVerified").lean()).map(u=>[String(u._id),u]));
  const memberPhotos=new Map((await Profile.find({user:{$in:memberIds}}).select("user photos").lean()).map(p=>[String(p.user),p.photos?.[0]??null]));
  const membersOf=(participants:unknown[])=>participants.map(String).filter(id=>!hidden.has(id)&&memberUsers.has(id)).map(id=>({id,name:memberUsers.get(id)!.name,photoId:memberPhotos.get(id)??null,verified:!!memberUsers.get(id)!.identityVerified,own:id===req.userId}));
  const interests=await ActivityInterest.find({activity:{$in:rows.map(r=>r._id)},user:req.userId}).select("activity status").lean();
  const groups=await PlanGroup.find({activity:{$in:rows.map(r=>r._id)}}).select("activity").lean();
  res.json({data:rows.filter(r=>!hidden.has(String(r.creator)) && creators.some(u=>String(u._id)===String(r.creator))).map(r=>({id:String(r._id),organizerId:String(r.creator),organizerName:creators.find(u=>String(u._id)===String(r.creator))?.name ?? "Member",organizerPhotoId:profiles.find(p=>String(p.user)===String(r.creator))?.photos?.[0] ?? null,organizerVerified:!!creators.find(u=>String(u._id)===String(r.creator))?.identityVerified,title:r.title,description:r.description,startsAt:r.startsAt,endsAt:r.endsAt,capacity:r.capacity,memberCount:r.participants.length+1,members:membersOf(r.participants),own:String(r.creator)===req.userId,status:String(r.creator)===req.userId?"owner":interests.find(i=>String(i.activity)===String(r._id))?.status??"none",chatId:String(r.creator)===req.userId || interests.some(i=>String(i.activity)===String(r._id)&&i.status==="accepted") ? String(groups.find(g=>String(g.activity)===String(r._id))?._id??"") : null}))});
 });
 router.post("/",async(req:AuthedRequest,res)=>{
  const owner=await User.findById(req.userId).select("restrictions").lean();if(owner?.restrictions?.posting || owner?.restrictions?.messaging)throw fail(403,"Your account is restricted. Contact support to appeal.");
  const eventId=objectId.parse(req.params.eventId), body=z.object({title:z.string().trim().min(2).max(100).default("Event hangout"),description:z.string().trim().max(1500).default(""),startsAt:z.iso.datetime(),endsAt:z.iso.datetime(),capacity:z.number().int().min(2).max(100)}).strict().parse(req.body);
  let result={id:"",chatId:""};
  await mongoose.connection.transaction(async session=>{
   const event=await ExperienceEvent.findOneAndUpdate({_id:eventId,active:true,reviewStatus:"PUBLISHED",attendees:req.userId,endsAt:{$gt:new Date()}},{$inc:{hangoutRevision:1}},{new:true,session});
   if(!event)throw fail(404,"Join this event before creating a hangout.");
   if(await Activity.exists({experienceEvent:eventId,status:"active",ownerState:"live",endsAt:{$gt:new Date()},$or:[{creator:req.userId},{participants:req.userId}]}).session(session))throw fail(409,"Leave or close your existing hangout before creating another.");
   if(body.capacity<(event.groupMin??2)||body.capacity>(event.groupMax??100))throw fail(400,"Hangout capacity must be within the event group limits.");
   const start=new Date(body.startsAt),end=new Date(body.endsAt);
   if(start<=new Date()||start<event.startsAt||end>event.endsAt||end<=start)throw fail(400,"Choose a future time within the event dates.");
   const [activity]=await Activity.create([{creator:req.userId,experienceEvent:event._id,visibility:"private",activityType:"group",participationPolicy:"approval",type:"together",category:"food",title:body.title,description:body.description,zone:event.locationLabel||"Restaurant",startsAt:start,endsAt:end,capacity:body.capacity,participants:[],status:"active",ownerState:"live"}],{session});
   const [group]=await PlanGroup.create([{activity:activity!._id,messagingMode:"everyone"}],{session});
   await PlanGroupMember.create([{group:group!._id,user:req.userId,joinedAfter:0,lastReadSequence:0}],{session});
   result={id:String(activity!._id),chatId:String(group!._id)};
  });res.status(201).json({data:result});
 });
 router.post("/:hangoutId/request",async(req:AuthedRequest,res)=>{
  const user=await User.findById(req.userId).select("restrictions").lean();if(user?.restrictions?.messaging)throw fail(403,"Messaging is restricted. Contact support to appeal.");const eventId=objectId.parse(req.params.eventId), hangoutId=objectId.parse(req.params.hangoutId);z.object({}).strict().parse(req.body);
  await mongoose.connection.transaction(async session=>{
   const event=await ExperienceEvent.findOneAndUpdate({_id:eventId,active:true,reviewStatus:"PUBLISHED",attendees:req.userId,endsAt:{$gt:new Date()}},{$inc:{hangoutRevision:1}},{new:true,session});
   const activity=await Activity.findOneAndUpdate({_id:hangoutId,experienceEvent:eventId,status:"active",ownerState:"live",startsAt:{$gt:new Date()}},{$inc:{experienceGuardRevision:1}},{new:true,session});
   if(!event||!activity||String(activity.creator)===req.userId||!event.attendees.some(m=>String(m)===String(activity.creator)))throw fail(404,"Hangout unavailable.");
   if(await Activity.exists({experienceEvent:eventId,status:"active",ownerState:"live",endsAt:{$gt:new Date()},$or:[{creator:req.userId},{participants:req.userId}]}).session(session))throw fail(409,"You already belong to a hangout for this event.");
   if(await Block.exists({$or:[{user:req.userId,target:activity.creator},{user:activity.creator,target:req.userId}]}).session(session))throw fail(404,"Hangout unavailable.");
   if(activity.participants.length+1 >= (activity.capacity??0))throw fail(409,"This hangout is full.");
   const existing=await ActivityInterest.findOne({activity:hangoutId,user:req.userId}).session(session);
   if(existing){if(["pending","accepted"].includes(existing.status))return;existing.status="pending";await existing.save({session});}
   else await ActivityInterest.create([{activity:hangoutId,user:req.userId,status:"pending"}],{session});
  });res.status(201).json({data:{status:"pending"}});
 });
 router.get("/:hangoutId/requests",async(req:AuthedRequest,res)=>{
  const eventId=objectId.parse(req.params.eventId),hangoutId=objectId.parse(req.params.hangoutId);
  const activity=await Activity.findOne({_id:hangoutId,experienceEvent:eventId,creator:req.userId,status:"active"}).lean();
  if(!activity||!(await ExperienceEvent.exists({_id:eventId,active:true,reviewStatus:"PUBLISHED",attendees:req.userId,endsAt:{$gt:new Date()}})))throw fail(404,"Hangout unavailable.");
  const rows=await ActivityInterest.find({activity:hangoutId,status:"pending"}).populate<{user:{_id:mongoose.Types.ObjectId;name:string;status:string}|null}>("user","name status").lean();
  const blocks=await Block.find({$or:[{user:req.userId},{target:req.userId}]}).select("user target").lean();
  const hidden=new Set(blocks.map(b=>String(b.user)===req.userId?String(b.target):String(b.user)));
  const profiles=await Profile.find({user:{$in:rows.filter(r=>r.user).map(r=>r.user!._id)}}).select("user photos").lean();
  res.json({data:rows.filter(r=>r.user?.status==="active"&&!hidden.has(String(r.user._id))).map(r=>({id:String(r._id),userId:String(r.user!._id),name:r.user!.name,photoId:profiles.find(p=>String(p.user)===String(r.user!._id))?.photos?.[0]??null}))});
 });
 router.post("/:hangoutId/close",async(req:AuthedRequest,res)=>{
  const eventId=objectId.parse(req.params.eventId),hangoutId=objectId.parse(req.params.hangoutId);z.object({}).strict().parse(req.body);
  await mongoose.connection.transaction(async session=>{
   if(!(await ExperienceEvent.findOneAndUpdate({_id:eventId},{$inc:{hangoutRevision:1}},{new:true,session})))throw fail(404,"Event unavailable.");
   const activity=await Activity.findOneAndUpdate({_id:hangoutId,experienceEvent:eventId,creator:req.userId,status:"active",ownerState:"live"},{$set:{ownerState:"closed"},$inc:{groupChatRevision:1}},{new:true,session});
   if(!activity)throw fail(404,"Hangout unavailable.");
   if(await ExperienceBooking.exists({activity:hangoutId,status:"confirmed"}).session(session) || await ExperienceBookingProposal.exists({activity:hangoutId,status:"pending"}).session(session))throw fail(409,"Cancel the booking before closing this hangout.");
   await ActivityInterest.updateMany({activity:hangoutId,status:"pending"},{$set:{status:"cancelled"}},{session});
  });res.json({data:{status:"closed"}});
 });
 router.post("/:hangoutId/leave",async(req:AuthedRequest,res)=>{
  const eventId=objectId.parse(req.params.eventId),hangoutId=objectId.parse(req.params.hangoutId);z.object({}).strict().parse(req.body);
  await mongoose.connection.transaction(async session=>{
   if(!(await ExperienceEvent.findOneAndUpdate({_id:eventId},{$inc:{hangoutRevision:1}},{new:true,session})))throw fail(404,"Event unavailable.");
   const membership=await ActivityInterest.findOne({activity:hangoutId,user:req.userId,status:{$in:["accepted","pending"]}}).select("status").session(session);
   if(!membership)throw fail(404,"Hangout unavailable.");
   const activity=await Activity.findOneAndUpdate({_id:hangoutId,experienceEvent:eventId,status:"active",creator:{$ne:req.userId}},{$pull:{participants:req.userId},$inc:{groupChatRevision:1}},{new:true,session});
   if(!activity)throw fail(404,"Hangout unavailable.");
   if(membership.status === "accepted" && (await ExperienceBooking.exists({activity:hangoutId,status:"confirmed"}).session(session) || await ExperienceBookingProposal.exists({activity:hangoutId,status:"pending"}).session(session)))throw fail(409,"The organizer must cancel the booking before members can leave.");
   await ActivityInterest.updateOne({activity:hangoutId,user:req.userId,status:{$in:["accepted","pending"]}},{$set:{status:"cancelled"}},{session});
   const group=await PlanGroup.findOne({activity:hangoutId}).session(session);if(group)await PlanGroupMember.updateOne({group:group._id,user:req.userId},{$set:{removedAt:new Date()}},{session});
  });res.json({data:{status:"left"}});
 });
 router.post("/:hangoutId/requests/:requestId/decline",async(req:AuthedRequest,res)=>{
  const eventId=objectId.parse(req.params.eventId),hangoutId=objectId.parse(req.params.hangoutId),requestId=objectId.parse(req.params.requestId);z.object({}).strict().parse(req.body);
  await mongoose.connection.transaction(async session=>{
   const event=await ExperienceEvent.findOneAndUpdate({_id:eventId,active:true,reviewStatus:"PUBLISHED",attendees:req.userId,endsAt:{$gt:new Date()}},{$inc:{hangoutRevision:1}},{new:true,session});
   const activity=await Activity.findOne({_id:hangoutId,experienceEvent:eventId,creator:req.userId,status:"active"}).session(session);
   if(!event||!activity)throw fail(404,"Hangout unavailable.");
   const result=await ActivityInterest.updateOne({_id:requestId,activity:hangoutId,status:"pending"},{$set:{status:"declined"}},{session});if(!result.modifiedCount)throw fail(409,"Request unavailable.");
  });res.json({data:{status:"declined"}});
 });
 router.post("/:hangoutId/requests/:requestId/accept",async(req:AuthedRequest,res)=>{
  const eventId=objectId.parse(req.params.eventId),hangoutId=objectId.parse(req.params.hangoutId),requestId=objectId.parse(req.params.requestId);z.object({}).strict().parse(req.body);
  await mongoose.connection.transaction(async session=>{
   const interest=await ActivityInterest.findOne({_id:requestId,activity:hangoutId,status:"pending"}).session(session);if(!interest)throw fail(404,"Request unavailable.");
   const event=await ExperienceEvent.findOneAndUpdate({_id:eventId,active:true,reviewStatus:"PUBLISHED",attendees:{$all:[req.userId,interest.user]},endsAt:{$gt:new Date()}},{$inc:{hangoutRevision:1}},{new:true,session});
   if(await Activity.exists({experienceEvent:eventId,status:"active",ownerState:"live",endsAt:{$gt:new Date()},$or:[{creator:interest.user},{participants:interest.user}]}).session(session))throw fail(409,"This member already belongs to a hangout for this event.");
   const activity=await Activity.findOneAndUpdate({_id:hangoutId,experienceEvent:eventId,creator:req.userId,status:"active",ownerState:"live",startsAt:{$gt:new Date()},$expr:{$lt:[{$add:[{$size:"$participants"},1]},"$capacity"]}},{$addToSet:{participants:interest.user},$inc:{groupChatRevision:1}},{new:true,session});
   if(!event||!activity)throw fail(409,"Hangout, event membership or capacity unavailable.");
   if(await Block.exists({$or:[{user:req.userId,target:interest.user},{user:interest.user,target:req.userId}]}).session(session))throw fail(404,"Request unavailable.");
   const restricted=await User.exists({_id:{$in:[req.userId,interest.user]},"restrictions.messaging":true}).session(session);
   if(restricted)throw fail(403,"A member cannot participate in group messaging.");
   const group=await PlanGroup.findOne({activity:activity._id}).session(session);if(!group)throw fail(409,"Hangout chat unavailable.");
   interest.status="accepted";await interest.save({session});
   const otherHangouts=await Activity.find({experienceEvent:eventId,_id:{$ne:hangoutId}}).select("_id").session(session).lean();
   await ActivityInterest.updateMany({activity:{$in:otherHangouts.map(row=>row._id)},user:interest.user,status:"pending"},{$set:{status:"cancelled"}},{session});
   await PlanGroupMember.findOneAndUpdate({group:group._id,user:interest.user},{$set:{removedAt:null,joinedAfter:group.lastSequence,lastReadSequence:group.lastSequence}},{upsert:true,new:true,session});
  });res.json({data:{status:"accepted"}});
 });
 return router;
}
