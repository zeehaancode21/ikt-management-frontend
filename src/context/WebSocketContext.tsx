import { createContext, useContext, useEffect, useMemo, useRef, useState, ReactNode, useCallback } from "react";
import { Client, Message as StompMessage, type StompSubscription } from "@stomp/stompjs";
import SockJS from "sockjs-client";
import { useAuth } from "./AuthContext";

import { logger } from "@/lib/logger";
import { API_BASE_URL } from "@/lib/config";

interface WebSocketContextValue {
  connected: boolean;
  // Message payloads are JSON from the backend; callers narrow them as needed.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  subscribe: <T = any>(destination: string, callback: (message: T) => void) => () => void;
  sendMessage: (destination: string, body: unknown) => void;
}

const WebSocketContext = createContext<WebSocketContextValue | undefined>(undefined);

// One wanted subscription. It is kept here so it can be (re)attached every time the socket
// connects: before the first connection finishes, and again after any reconnect.
interface Wanted {
  destination: string;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  callback: (message: any) => void;
  sub?: StompSubscription;
}

const attach = (client: Client, w: Wanted) => {
  w.sub = client.subscribe(w.destination, (message: StompMessage) => {
    let body: unknown;
    try {
      body = JSON.parse(message.body);
    } catch {
      body = message.body;
    }
    w.callback(body);
  });
};

export const WebSocketProvider = ({ children }: { children: ReactNode }) => {
  const { token, name } = useAuth();
  const clientRef = useRef<Client | null>(null);
  const wantedRef = useRef<Set<Wanted>>(new Set());
  const [connected, setConnected] = useState(false);

  useEffect(() => {
    if (!token || !name) return;

    const client = new Client({
      webSocketFactory: () => new SockJS(`${API_BASE_URL}/ws`),
      connectHeaders: {
        Authorization: `Bearer ${token}`,
      },
      reconnectDelay: 5000,
      heartbeatIncoming: 4000,
      heartbeatOutgoing: 4000,
      onConnect: () => {
        logger.log("WebSocket connected");
        // Attach everything that asked for updates earlier (or before a reconnect).
        wantedRef.current.forEach((w) => attach(client, w));
        setConnected(true);
      },
      onDisconnect: () => {
        logger.log("WebSocket disconnected");
        setConnected(false);
      },
      onWebSocketClose: () => {
        // The old subscriptions died with the socket; onConnect attaches them again.
        wantedRef.current.forEach((w) => {
          w.sub = undefined;
        });
        setConnected(false);
      },
      onStompError: (frame) => {
        logger.error("STOMP error", frame.headers?.message);
      },
    });

    client.activate();
    clientRef.current = client;

    return () => {
      wantedRef.current.forEach((w) => {
        w.sub = undefined;
      });
      clientRef.current = null;
      void client.deactivate();
      setConnected(false);
    };
  }, [token, name]);

  // Safe to call at any time: if the socket is not connected yet, the subscription is remembered
  // and attached the moment it connects (previously it was silently dropped).
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const subscribe = useCallback(<T = any,>(destination: string, callback: (message: T) => void) => {
    const w: Wanted = { destination, callback };
    wantedRef.current.add(w);
    const client = clientRef.current;
    if (client && client.connected) {
      try {
        attach(client, w);
      } catch {
        /* will be attached on the next connect */
      }
    }

    return () => {
      wantedRef.current.delete(w);
      try {
        w.sub?.unsubscribe();
      } catch {
        /* socket already closed */
      }
      w.sub = undefined;
    };
  }, []);

  const sendMessage = useCallback((destination: string, body: unknown) => {
    if (clientRef.current && clientRef.current.connected) {
      clientRef.current.publish({
        destination,
        body: JSON.stringify(body),
      });
    }
  }, []);

  const value = useMemo(
    () => ({ connected, subscribe, sendMessage }),
    [connected, subscribe, sendMessage]
  );

  return <WebSocketContext.Provider value={value}>{children}</WebSocketContext.Provider>;
};

export const useWebSocket = () => {
  const ctx = useContext(WebSocketContext);
  if (!ctx) throw new Error("useWebSocket must be used within WebSocketProvider");
  return ctx;
};