/**
 * Connectivity awareness for the mobile app.
 *
 * `expo-network` gives us a cheap synchronous-ish reachability probe; `AppState`
 * tells us when the app returns to the foreground (the main moment a reconnect
 * matters). Subscribers (realtime tables, the offline banner) listen here.
 */

import { AppState, type AppStateStatus } from "react-native";
import * as Network from "expo-network";

type ConnectivityListener = (online: boolean) => void;

let online = true;
let foreground = true;
const listeners = new Set<ConnectivityListener>();

function emit(): void {
  listeners.forEach((fn) => {
    try {
      fn(online);
    } catch {
      // ignore
    }
  });
}

export function isOnline(): boolean {
  return online;
}

export function isForeground(): boolean {
  return foreground;
}

export function subscribeConnectivity(listener: ConnectivityListener): () => void {
  listeners.add(listener);
  // Fire once with current state so callers can paint the right initial UI.
  try {
    listener(online);
  } catch {
    // ignore
  }
  return () => {
    listeners.delete(listener);
  };
}

export async function refreshConnectivity(): Promise<boolean> {
  try {
    const state = await Network.getNetworkStateAsync();
    const next = Boolean(state.isConnected && state.isInternetReachable !== false);
    if (next !== online) {
      online = next;
      emit();
    }
  } catch {
    // If the probe itself fails, assume we're still online rather than flashing
    // an offline banner on a transient native error.
  }
  return online;
}

let started = false;
let connectivityInterval: ReturnType<typeof setInterval> | undefined;
let appStateSubscription: ReturnType<typeof AppState.addEventListener> | undefined;

/** Starts the network poll + foreground listener. Safe to call more than once. */
export function startConnectivityWatch(): void {
  if (started) return;
  started = true;

  void refreshConnectivity();

  connectivityInterval = setInterval(() => {
    if (!foreground) return;
    void refreshConnectivity();
  }, 15_000);

  // Keep the interval referenced; the app process exits with the JS runtime.
  appStateSubscription = AppState.addEventListener("change", (status: AppStateStatus) => {
    foreground = status === "active";
    if (foreground) void refreshConnectivity();
  });
}

/** Stops the singleton watcher when its owning provider unmounts. */
export function stopConnectivityWatch(): void {
  if (!started) return;
  started = false;
  if (connectivityInterval) clearInterval(connectivityInterval);
  connectivityInterval = undefined;
  appStateSubscription?.remove();
  appStateSubscription = undefined;
}
