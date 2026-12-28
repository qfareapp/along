import { Share } from "react-native";

/** Share only public plan identifiers; access is still checked by the API. */
export function sharePlan(plan: { _id: string; title: string }) {
  const url = `https://stayalong.in/plan?id=${encodeURIComponent(plan._id)}`;
  return Share.share({ title: plan.title, message: `Join me on Along: ${plan.title}\n${url}` });
}
