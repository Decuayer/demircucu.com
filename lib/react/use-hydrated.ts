import { useSyncExternalStore } from "react";

const subscribe = () => () => {};

/**
 * Whether React has taken the page over (phase 9). False in the server HTML and during
 * hydration, true afterwards. A control that needs JavaScript is disabled until then: a click or a
 * typed value before that is otherwise lost without a sign (measured with delayed scripts), and a
 * form submitted without JavaScript falls back to a GET that puts its fields in the address bar.
 */
export function useHydrated(): boolean {
  return useSyncExternalStore(
    subscribe,
    () => true,
    () => false,
  );
}
