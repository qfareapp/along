import { router } from "expo-router";
import type { QueryClient } from "@tanstack/react-query";
import { api, storeSession } from "./api";
import { draftFromServer, syncDraft, type Completion } from "./onboarding";
import { useAlong } from "../store/useAlong";
import { useOnboarding } from "../store/useOnboarding";

export type MemberSession = {
  accessToken: string;
  refreshToken: string;
  user: { name: string };
};
/** Share session storage and setup recovery; OTP can open the Profile tab afterward. */
export async function finishMemberSignIn(
  result: MemberSession,
  client: QueryClient,
  register = false,
  openProfile = false,
) {
  await storeSession(result.accessToken, result.refreshToken);
  client.clear();
  const draft = useOnboarding.getState().draft;
  if (register && draft.completed) {
    try {
      await syncDraft(draft);
    } catch {
      /* Saved draft is retried from onboarding. */
    }
  } else {
    useOnboarding.getState().reset();
    try {
      const value = await api<Completion>("/onboarding");
      useOnboarding.getState().patch(draftFromServer(value));
    } catch {
      /* Onboarding provides a retry after authentication. */
    }
  }
  useAlong.getState().update({ name: result.user.name, welcomed: true });
  router.replace(
    useOnboarding.getState().draft.completed
      ? openProfile
        ? "/(tabs)/profile"
        : "/(tabs)"
      : "/onboarding",
  );
}
