import { useEffect, useRef, useState } from "react";
import { websocketUrl } from "../api";
import type { ScanSocketEvent } from "../types";

export type SocketState = "idle" | "connecting" | "open" | "reconnecting" | "closed";

export function useScanSocket(
  scanId: string | null,
  enabled: boolean,
  onEvent: (event: ScanSocketEvent) => void,
): SocketState {
  const [state, setState] = useState<SocketState>("idle");
  const handlerRef = useRef(onEvent);
  handlerRef.current = onEvent;

  useEffect(() => {
    if (!scanId || !enabled) {
      setState("idle");
      return;
    }

    let socket: WebSocket | null = null;
    let disposed = false;
    let retries = 0;
    let reconnectTimer: number | undefined;
    let pingTimer: number | undefined;

    const clearTimers = () => {
      if (reconnectTimer) window.clearTimeout(reconnectTimer);
      if (pingTimer) window.clearInterval(pingTimer);
    };

    const connect = () => {
      if (disposed) return;
      setState(retries === 0 ? "connecting" : "reconnecting");
      try {
        socket = new WebSocket(websocketUrl(scanId));
      } catch {
        setState("closed");
        return;
      }

      socket.onopen = () => {
        retries = 0;
        setState("open");
        pingTimer = window.setInterval(() => {
          if (socket?.readyState === WebSocket.OPEN) socket.send("ping");
        }, 20_000);
      };

      socket.onmessage = (message) => {
        try {
          const parsed = JSON.parse(message.data as string) as ScanSocketEvent;
          if (parsed && typeof parsed.type === "string") handlerRef.current(parsed);
        } catch {
          // Ignore malformed frames; the REST snapshot remains authoritative.
        }
      };

      socket.onerror = () => {
        socket?.close();
      };

      socket.onclose = (event) => {
        if (pingTimer) window.clearInterval(pingTimer);
        socket = null;
        if (disposed) return;
        setState("closed");
        if (event.code === 4404) return;
        retries += 1;
        if (retries <= 8) {
          const delay = Math.min(6000, 400 * 2 ** retries);
          reconnectTimer = window.setTimeout(() => {
            setState("reconnecting");
            connect();
          }, delay);
        }
      };
    };

    connect();

    return () => {
      disposed = true;
      clearTimers();
      if (socket) {
        socket.onclose = null;
        socket.onerror = null;
        socket.onmessage = null;
        try {
          socket.close();
        } catch {
          // already closing
        }
      }
    };
  }, [scanId, enabled]);

  return state;
}
