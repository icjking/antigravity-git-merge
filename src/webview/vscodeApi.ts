import { useEffect, useRef } from 'react';
import type { ExtToWebviewMessage, WebviewToExtMessage } from '../shared/protocol';

interface VsCodeApi {
  postMessage(message: unknown): void;
  getState<T>(): T | undefined;
  setState<T>(state: T): void;
}

declare global {
  interface Window {
    acquireVsCodeApi?: () => VsCodeApi;
    __AGY_MOCK_BRIDGE__?: {
      postMessage: (msg: WebviewToExtMessage) => void;
    };
  }
}

let cachedApi: VsCodeApi | null = null;

function getVsCodeApi(): VsCodeApi | null {
  if (cachedApi) {
    return cachedApi;
  }
  if (typeof window !== 'undefined' && typeof window.acquireVsCodeApi === 'function') {
    cachedApi = window.acquireVsCodeApi();
    return cachedApi;
  }
  return null;
}

export function postMessage(msg: WebviewToExtMessage): void {
  const api = getVsCodeApi();
  if (api) {
    api.postMessage(msg);
    return;
  }
  window.__AGY_MOCK_BRIDGE__?.postMessage(msg);
}

export function useExtensionMessages(
  handler: (msg: ExtToWebviewMessage) => void,
): void {
  const ref = useRef(handler);
  ref.current = handler;

  useEffect(() => {
    const listener = (event: MessageEvent<ExtToWebviewMessage>) => {
      if (event.data && typeof event.data === 'object' && 'type' in event.data) {
        ref.current(event.data);
      }
    };
    window.addEventListener('message', listener);
    return () => window.removeEventListener('message', listener);
  }, []);
}
