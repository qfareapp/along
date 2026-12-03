/** Process-local capability state, never a claim of provider health. */
export const runtimeStatus: {
  sockets: boolean;
  initialization: "unmanaged" | "initializing" | "ready";
} = { sockets: false, initialization: "unmanaged" };
