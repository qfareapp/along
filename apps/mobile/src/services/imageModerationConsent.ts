import { create } from "zustand";

type Pending = { resolve: (agreed: boolean) => void };
/** Holds the open "Photo safety check" popup until the member answers it. */
export const usePhotoSafetyPrompt = create<{
  pending: Pending | null;
  answer: (agreed: boolean) => void;
}>()((set, get) => ({
  pending: null,
  answer: (agreed) => {
    get().pending?.resolve(agreed);
    set({ pending: null });
  },
}));
/** Ask before a photo goes through the automated safety check. */
export function confirmImageModeration(): Promise<boolean> {
  // A second request while one is open cancels the first.
  usePhotoSafetyPrompt.getState().pending?.resolve(false);
  return new Promise((resolve) =>
    usePhotoSafetyPrompt.setState({ pending: { resolve } }),
  );
}
