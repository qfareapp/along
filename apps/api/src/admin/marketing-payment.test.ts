import { test } from "node:test";
import assert from "node:assert/strict";
import { calculateMarketingPayment, type PaymentTerms } from "./marketing-payment.js";
const t:PaymentTerms={model:"hybrid",fixedPaise:30000,viewsRatePerThousandPaise:5000,minimumViews:0,viewsCapPaise:250000,clickRatePaise:50,minimumVisitors:0,clickCapPaise:100000,totalCapPaise:380000,bonusPaise:0,deductionPaise:0};
test("example uses integer paise",()=>{const r=calculateMarketingPayment(t,30000,800);assert.equal(r.viewsIncentivePaise,150000);assert.equal(r.clickIncentivePaise,40000);assert.equal(r.payablePaise,220000);});
test("thresholds and caps apply",()=>{const terms={...t,minimumViews:100,minimumVisitors:10,totalCapPaise:33000};assert.equal(calculateMarketingPayment(terms,99,9).payablePaise,30000);const r=calculateMarketingPayment(terms,1000000,1000000);assert.equal(r.viewsIncentivePaise,250000);assert.equal(r.clickIncentivePaise,100000);assert.equal(r.payablePaise,33000);});
test("models include only their permitted components",()=>{assert.equal(calculateMarketingPayment({...t,model:"fixed"},30000,800).payablePaise,30000);assert.equal(calculateMarketingPayment({...t,model:"views"},30000,800).payablePaise,150000);assert.equal(calculateMarketingPayment({...t,model:"clicks"},30000,800).payablePaise,40000);});
test("rounding and negative payout",()=>{assert.equal(calculateMarketingPayment({...t,fixedPaise:0,viewsRatePerThousandPaise:1},500,0).payablePaise,1);assert.equal(calculateMarketingPayment({...t,deductionPaise:50000},0,0).payablePaise,0);});
test("rejects invalid numbers",()=>{for(const n of [-1,0.5,Number.MAX_SAFE_INTEGER+1,NaN])assert.throws(()=>calculateMarketingPayment(t,n,0));});
