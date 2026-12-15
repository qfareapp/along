import React, { useEffect, useState } from "react";
import { Redirect } from "expo-router";
import { useAlong } from "../store/useAlong";
import Welcome from "../features/Welcome";
import { demoMode } from "../services/api";
import { useCompletion } from "../services/onboarding";
import { LOADING_CYCLE_MS, LoadingScreen } from "../components/LoadingScreen";

// On a cold start, stay long enough for the logo reveal to finish.
const MIN_LAUNCH_MS = LOADING_CYCLE_MS * 0.9;
let introShown = false;

export default function Index() {
  const { hydrated, welcomed } = useAlong();
  const progress = useCompletion(hydrated && welcomed);
  const [introDone, setIntroDone] = useState(introShown);
  useEffect(() => {
    if (introDone) return;
    const timer = setTimeout(() => {
      introShown = true;
      setIntroDone(true);
    }, MIN_LAUNCH_MS);
    return () => clearTimeout(timer);
  }, [introDone]);
  if (!introDone || !hydrated || (welcomed && !demoMode && progress.isPending))
    return <LoadingScreen />;
  if (
    welcomed &&
    !demoMode &&
    progress.data?.state === "quick_start_incomplete"
  )
    return <Redirect href="/onboarding" />;
  return welcomed ? <Redirect href="/(tabs)" /> : <Welcome />;
}
