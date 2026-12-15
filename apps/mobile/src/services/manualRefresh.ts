import { useRef, useState } from "react";

/** Show pull-to-refresh feedback only for a refresh the user requested. */
export function useManualRefresh() {
  const [refreshing, setRefreshing] = useState(false);
  const running = useRef(false);
  function run(task: () => Promise<unknown>) {
    if (running.current) return;
    running.current = true;
    setRefreshing(true);
    void Promise.resolve().then(task).catch(() => {}).finally(() => {
      running.current = false;
      setRefreshing(false);
    });
  }
  return { refreshing, run };
}
