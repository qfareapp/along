export const supportEmail: string;
export const policyVersion: string;
export const policies: Record<"terms" | "privacy" | "child-safety" | "delete-account" | "plan-terms", { title: string; sections: { title: string; body: string }[] }>;
