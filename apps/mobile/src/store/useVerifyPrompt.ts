import { create } from "zustand";

/** Shown when an action needs a verified member (selfie matched to photo). */
export const useVerifyPrompt = create<{
  open: boolean;
  show: () => void;
  hide: () => void;
}>()((set) => ({
  open: false,
  show: () => set({ open: true }),
  hide: () => set({ open: false }),
}));
