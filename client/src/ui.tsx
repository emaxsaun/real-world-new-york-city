// Two small shell components: a full-screen frame that never lets the
// game be cut off, and the map-data refresh status line in the info panel.

import type { CSSProperties, MouseEvent, ReactNode } from "react";
import type { RefreshStatus } from "../../server/src/runtime";

function Fill({
  children,
  className,
  onContextMenu,
  onClickCapture,
}: {
  children: ReactNode;
  className?: string;
  onContextMenu?: (e: MouseEvent<HTMLDivElement>) => void;
  onClickCapture?: (e: MouseEvent<HTMLDivElement>) => void;
}) {
  return (
    <div
      className={`min-h-0 flex-1 ${className ?? ""}`}
      onContextMenu={onContextMenu}
      onClickCapture={onClickCapture}
    >
      {children}
    </div>
  );
}

/** Exactly one screen, always: dynamic viewport height so a phone browser's
 * collapsing URL bar never eats the controls, and 100vh on a Home
 * Screen launch (theme.css publishes it as --rw-app-height), which
 * is what makes iOS grow the short initial-portrait app to the
 * full screen instead of leaving a bar under the game.
 * Safe-area padding lives on the HUD pieces themselves (pt-safe / pb-safe). */
export function OneScreen({
  children,
  maxWidth,
}: {
  children: ReactNode;
  maxWidth?: string;
}) {
  const style: CSSProperties = {
    height: "var(--rw-app-height, 100dvh)",
    ...(maxWidth ? { maxWidth } : {}),
  };
  return (
    <div className="mx-auto flex w-full flex-col overflow-hidden" style={style}>
      {children}
    </div>
  );
}
OneScreen.Fill = Fill;

export function RefreshStatusLine({
  status,
  mutation,
}: {
  status: RefreshStatus;
  mutation: { isPending: boolean };
}) {
  if (mutation.isPending || status.running) {
    return <p>Re-pulling {status.label} from OpenStreetMap…</p>;
  }
  if (status.lastSuccessAt) {
    return (
      <p>
        Map data last re-pulled{" "}
        {new Date(status.lastSuccessAt).toLocaleString(undefined, {
          month: "short",
          day: "numeric",
          hour: "numeric",
          minute: "2-digit",
        })}
        . The city re-pulls itself daily; unvisited neighborhoods are always
        fetched live the first time you go there.
      </p>
    );
  }
  if (status.lastError) {
    return <p>The last map-data pull did not finish: {status.lastError}</p>;
  }
  return <p>The city re-pulls itself daily from OpenStreetMap.</p>;
}
