import { useEffect, useState } from "react";

/** Refresh visible cards as their end time passes, including cached API responses. */
export function useVisibilityClock() {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  return now;
}
export function isVisiblePlan(
  plan: {
    startsAt: string;
    endsAt: string | null;
    recurring?: boolean;
    ownerState?: string;
    publicationStatus?: string;
  },
  now: number,
) {
  if (
    (plan.ownerState && plan.ownerState !== "live") ||
    (plan.publicationStatus && plan.publicationStatus !== "active")
  )
    return false;
  if (plan.endsAt) return new Date(plan.endsAt).getTime() > now;
  return !!plan.recurring || new Date(plan.startsAt).getTime() > now;
}
/**
 * Events worth listing on the Experiences page: still running, and for people
 * who haven't joined, still open and not full. Joined events stay until they end.
 */
export function isListableEvent(
  event: {
    startsAt: string;
    endsAt: string;
    capacity: number;
    attendeeCount: number;
    joined: boolean;
  },
  now: number,
) {
  if (new Date(event.endsAt).getTime() <= now) return false;
  if (event.joined) return true;
  return (
    new Date(event.startsAt).getTime() > now &&
    event.attendeeCount < event.capacity
  );
}
export function isVisibleEvent(event: { endsAt: string }, now: number) {
  return new Date(event.endsAt).getTime() > now;
}
