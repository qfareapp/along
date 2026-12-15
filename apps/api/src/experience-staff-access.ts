import type { ClientSession } from "mongoose";
import { ExperienceBranch, ExperienceBranchStaff } from "./experience-models.js";
import { RestaurantPartner, RestaurantPartnerMember } from "./restaurant-partner-models.js";
export async function canManageBranch(userId:unknown, branchId:unknown, session?:ClientSession) {
 const branch=await ExperienceBranch.findOne({_id:branchId,active:true}).select("restaurantId verified").session(session??null).lean();
 if(!branch)return false;
 if(!branch.restaurantId)return !!(await ExperienceBranchStaff.exists({branchId,user:userId,active:true}).session(session??null));
 if(!branch.verified)return false;
 return !!(await RestaurantPartner.exists({_id:branch.restaurantId,status:"ACTIVE",profileStatus:"VERIFIED"}).session(session??null)) && !!(await RestaurantPartnerMember.exists({restaurant:branch.restaurantId,user:userId,active:true,role:{$in:["OWNER","STAFF"]}}).session(session??null));
}
export async function managedBranchIds(userId:unknown) {
 const direct=await ExperienceBranchStaff.find({user:userId,active:true}).distinct("branchId");
 const memberships=await RestaurantPartnerMember.find({user:userId,active:true,role:{$in:["OWNER","STAFF"]}}).distinct("restaurant");
 const partners=await RestaurantPartner.find({_id:{$in:memberships},status:"ACTIVE",profileStatus:"VERIFIED"}).distinct("_id");
 return ExperienceBranch.find({active:true,$or:[{_id:{$in:direct},restaurantId:{$exists:false}},{restaurantId:{$in:partners},verified:true}]}).distinct("_id");
}
