import { test } from "node:test";
import assert from "node:assert/strict";
import { classifyMarketingRequest } from "./marketing-redirect.js";
test("classifies common mobile, desktop, preview, and in-app browsers",()=>{
 assert.deepEqual(classifyMarketingRequest("Mozilla/5.0 (Linux; Android 14) Chrome/123 Mobile Safari/537"),{device:"android",browser:"chrome",bot:false});
 assert.equal(classifyMarketingRequest("Mozilla/5.0 (iPhone) Instagram 321 Mobile Safari/604").bot,false);
 assert.equal(classifyMarketingRequest("facebookexternalhit/1.1").bot,true);
 assert.equal(classifyMarketingRequest("Mozilla/5.0 (iPad; CPU OS 17_0) Safari/604").device,"ios");
 assert.equal(classifyMarketingRequest("").bot,true);
});
