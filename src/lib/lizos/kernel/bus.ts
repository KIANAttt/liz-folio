import type {
  LizOsBus,
  LizOsBusEvents,
  LizOsToast,
  LizOsToastTone,
} from '@/lib/lizos/types';

type GenericHandler = (payload: unknown) => void;
type ToastListener = (toast: LizOsToast | null) => void;

const DEFAULT_TOAST_DURATION_MS = 1400;

export function createLizOsBus(): LizOsBus {
  const listeners = new Map<string, Set<GenericHandler>>();
  const toastListeners = new Set<ToastListener>();

  let currentToast: LizOsToast | null = null;
  let toastSeq = 0;
  let toastTimer: number | null = null;
  let destroyed = false;

  const clearToastTimer = () => {
    if (toastTimer !== null) {
      window.clearTimeout(toastTimer);
      toastTimer = null;
    }
  };

  const emitToast = () => {
    toastListeners.forEach((cb) => {
      try {
        cb(currentToast);
      } catch {}
    });
  };

  const clearToast = () => {
    clearToastTimer();
    if (currentToast === null) return;
    currentToast = null;
    emitToast();
  };

  function on<K extends keyof LizOsBusEvents>(
    event: K,
    handler: (payload: LizOsBusEvents[K]) => void
  ): () => void;
  function on(event: string, handler: GenericHandler): () => void;
  function on(event: string, handler: (payload: never) => void): () => void {
    if (destroyed) return () => {};
    let set = listeners.get(event);
    if (!set) {
      set = new Set();
      listeners.set(event, set);
    }
    const wrapped = handler as unknown as GenericHandler;
    set.add(wrapped);
    return () => {
      const target = listeners.get(event);
      if (!target) return;
      target.delete(wrapped);
      if (target.size === 0) listeners.delete(event);
    };
  }

  function emit<K extends keyof LizOsBusEvents>(event: K, payload: LizOsBusEvents[K]): void;
  function emit(event: string, payload?: unknown): void;
  function emit(event: string, payload?: unknown): void {
    if (destroyed) return;
    const set = listeners.get(event);
    if (!set || set.size === 0) return;
    [...set].forEach((fn) => {
      try {
        fn(payload);
      } catch {}
    });
  }

  function toast(
    message: string,
    tone: LizOsToastTone = 'info',
    durationMs = DEFAULT_TOAST_DURATION_MS
  ): void {
    if (destroyed) return;
    const clean = message.trim();
    if (!clean) return;
    clearToastTimer();
    toastSeq += 1;
    const safeDuration = Math.max(400, Math.min(8000, durationMs));
    currentToast = {
      id: toastSeq,
      message: clean,
      tone,
      durationMs: safeDuration,
    };
    emitToast();
    if (typeof window !== 'undefined') {
      const capturedId = toastSeq;
      toastTimer = window.setTimeout(() => {
        toastTimer = null;
        if (!destroyed && currentToast?.id === capturedId) {
          currentToast = null;
          emitToast();
        }
      }, safeDuration);
    }
  }

  function getToast(): LizOsToast | null {
    return currentToast;
  }

  function subscribeToast(cb: ToastListener): () => void {
    if (destroyed) return () => {};
    toastListeners.add(cb);
    cb(currentToast);
    return () => {
      toastListeners.delete(cb);
    };
  }

  function destroy(): void {
    if (destroyed) return;
    destroyed = true;
    clearToastTimer();
    currentToast = null;
    listeners.clear();
    toastListeners.clear();
  }

  return {
    on,
    emit,
    toast,
    clearToast,
    getToast,
    subscribeToast,
    destroy,
  };
}
