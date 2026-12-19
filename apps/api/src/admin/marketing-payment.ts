/** Money amounts are integer paise. */
export type PaymentTerms = { model: "fixed" | "views" | "clicks" | "hybrid"; fixedPaise: number; viewsRatePerThousandPaise: number; minimumViews: number; viewsCapPaise: number; clickRatePaise: number; minimumVisitors: number; clickCapPaise: number; totalCapPaise: number; bonusPaise: number; deductionPaise: number };
export function calculateMarketingPayment(t: PaymentTerms, organicViews: number, uniqueVisitors: number) {
 const values = [organicViews, uniqueVisitors, t.fixedPaise, t.viewsRatePerThousandPaise, t.minimumViews, t.viewsCapPaise, t.clickRatePaise, t.minimumVisitors, t.clickCapPaise, t.totalCapPaise, t.bonusPaise, t.deductionPaise];
 if (values.some(v => !Number.isSafeInteger(v) || v < 0)) throw new Error("Payment inputs must be non-negative safe integers.");
 if (!["fixed", "views", "clicks", "hybrid"].includes(t.model)) throw new Error("Invalid payment model.");
 const min=(a:bigint,b:bigint)=>a<b?a:b;
 const fixed=t.model==="fixed"||t.model==="hybrid"?BigInt(t.fixedPaise):0n;
 const views=(t.model==="views"||t.model==="hybrid")&&organicViews>=t.minimumViews?min((BigInt(organicViews)*BigInt(t.viewsRatePerThousandPaise)+500n)/1000n,BigInt(t.viewsCapPaise)):0n;
 const clicks=(t.model==="clicks"||t.model==="hybrid")&&uniqueVisitors>=t.minimumVisitors?min(BigInt(uniqueVisitors)*BigInt(t.clickRatePaise),BigInt(t.clickCapPaise)):0n;
 const gross=fixed+views+clicks+BigInt(t.bonusPaise)-BigInt(t.deductionPaise), payable=min(gross>0n?gross:0n,BigInt(t.totalCapPaise));
 const safe=(n:bigint)=>{if(n>BigInt(Number.MAX_SAFE_INTEGER)||n<BigInt(Number.MIN_SAFE_INTEGER))throw new Error("Payment amount exceeds the safe integer range.");return Number(n);};
 return {fixedPaise:safe(fixed),viewsIncentivePaise:safe(views),clickIncentivePaise:safe(clicks),bonusPaise:t.bonusPaise,deductionPaise:t.deductionPaise,grossPaise:safe(gross),payablePaise:safe(payable)};
}
