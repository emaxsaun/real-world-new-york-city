import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import "./theme.css";

// Repeatable city variation for the driving recorder only.
const benchParams = new URLSearchParams(window.location.search);
if (benchParams.has("bench")) {
  let state = (Number(benchParams.get("seed") ?? 12345) >>> 0) || 12345;
  Math.random = () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

// Home Screen launches on iOS start one status bar short in
// portrait: on the owner's iPhone 15 Pro Max the viewport is
// 873 of the 932pt screen (59 = the top safe-area inset), the
// missing strip sits unpaintable below the page, and only a
// rotation used to force the recalculation that filled the
// display. The cure is the root's height unit, not a pixel
// height: theme.css sizes html/body at 100vh in standalone
// (100dvh in a tab), and iOS then grows the app to the full
// screen within about a second and fires resize. The previous
// fix published screen.height in pixels and pinned html/body
// fixed at it — iOS never grew, the strip stayed, the rotate
// workaround died, and the bottom buttons were cut off at the
// 873 line (owner's shots, 2026-12-23). Never reintroduce a
// pixel app height or a fixed body here.
//
// Until the grow lands (or if a future iOS never grows), the
// shell is 100vh tall while only innerHeight of it can paint,
// so publish that gap: theme.css lifts the bottom controls by
// it, keeping every thumb button above the visible bottom in
// both states. After the grow — or a rotation — the gap is 0
// and the controls sit at their learned offsets. In a browser
// tab nothing is overridden: dvh keeps governing.
const standalone =
  window.matchMedia?.("(display-mode: standalone)").matches ||
  window.matchMedia?.("(display-mode: fullscreen)").matches ||
  (navigator as { standalone?: boolean }).standalone === true;
if (standalone) {
  document.documentElement.classList.add("rw-standalone");
  const publishGap = () => {
    const portrait = window.innerHeight >= window.innerWidth;
    const screenSide = portrait
      ? Math.max(window.screen.width, window.screen.height)
      : Math.min(window.screen.width, window.screen.height);
    const gap = Math.min(96, Math.max(0, screenSide - window.innerHeight));
    document.documentElement.style.setProperty(
      "--rw-shell-gap", `${Math.round(gap)}px`);
  };
  const publishSoon = () => {
    publishGap();
    // iOS settles the standalone viewport over the first frames
    // and after each rotation; republish through that window.
    requestAnimationFrame(publishGap);
    for (const delay of [50, 300, 700, 1200])
      window.setTimeout(publishGap, delay);
  };
  publishSoon();
  window.addEventListener("resize", publishGap);
  window.addEventListener("orientationchange", publishSoon);
  window.visualViewport?.addEventListener("resize", publishGap);
  window.addEventListener("pageshow", publishSoon);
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
