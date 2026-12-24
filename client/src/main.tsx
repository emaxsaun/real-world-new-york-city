import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import "./theme.css";

// Home Screen standalone launches on iOS report a short dynamic
// viewport in initial portrait — the dark blue bar under the game
// on the owner's iPhone 15 Pro Max (2026-12-23) — and only a
// rotation forced the recalculation that filled the display.
// Standalone has no browser chrome to hide behind, so the true
// height is the screen's own: publish it as --rw-app-height and
// let the shell size from that instead of the stale first dvh.
// In a browser tab nothing is overridden: dvh keeps governing.
const standalone =
  window.matchMedia?.("(display-mode: standalone)").matches ||
  (navigator as { standalone?: boolean }).standalone === true;
if (standalone) {
  document.documentElement.classList.add("rw-standalone");
  const publishHeight = () => {
    const portrait = window.innerHeight >= window.innerWidth;
    const screenSide = portrait
      ? Math.max(window.screen.width, window.screen.height)
      : Math.min(window.screen.width, window.screen.height);
    const height = Math.max(
      window.innerHeight,
      window.visualViewport?.height ?? 0,
      screenSide,
    );
    document.documentElement.style.setProperty(
      "--rw-app-height", `${Math.round(height)}px`);
  };
  publishHeight();
  window.addEventListener("resize", publishHeight);
  window.addEventListener("orientationchange", publishHeight);
  window.visualViewport?.addEventListener("resize", publishHeight);
  window.addEventListener("pageshow", publishHeight);
  // iOS settles the standalone viewport over the first frames;
  // republish through that window so no rotation is needed.
  requestAnimationFrame(publishHeight);
  for (const delay of [50, 150, 400, 1000])
    window.setTimeout(publishHeight, delay);
}

const rootEl = document.getElementById("root");
if (!rootEl) {
  throw new Error("missing root element");
}

// A game, not a dashboard: a tile fetch that fails is retried by the
// streamer itself on its own clock, and coming back to the tab should
// never rebuild the city under the player.
const queryClient = new QueryClient({
  defaultOptions: {
    queries: { retry: 1, refetchOnWindowFocus: false },
  },
});

createRoot(rootEl).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <App />
    </QueryClientProvider>
  </StrictMode>,
);
