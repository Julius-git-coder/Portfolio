import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion } from "framer-motion";
import { CircleAlert, CircleCheck, Info, TriangleAlert, X } from "lucide-react";

const ToastContext = createContext(null);

const toastStyles = {
  success: {
    icon: CircleCheck,
    iconClass: "bg-emerald-50 text-emerald-700",
    borderClass: "border-emerald-200",
    role: "status",
    duration: 4500,
  },
  error: {
    icon: CircleAlert,
    iconClass: "bg-red-50 text-red-700",
    borderClass: "border-red-200",
    role: "alert",
    duration: 6500,
  },
  warning: {
    icon: TriangleAlert,
    iconClass: "bg-amber-50 text-amber-700",
    borderClass: "border-amber-200",
    role: "status",
    duration: 5500,
  },
  info: {
    icon: Info,
    iconClass: "bg-blue-50 text-blue-700",
    borderClass: "border-blue-200",
    role: "status",
    duration: 4500,
  },
};

const confirmationStyles = {
  primary: {
    icon: Info,
    iconClass: "bg-blue-50 text-blue-700",
    buttonClass: "bg-blue-600 hover:bg-blue-700 focus-visible:ring-blue-500",
  },
  warning: {
    icon: TriangleAlert,
    iconClass: "bg-amber-50 text-amber-700",
    buttonClass: "bg-amber-600 hover:bg-amber-700 focus-visible:ring-amber-500",
  },
  danger: {
    icon: CircleAlert,
    iconClass: "bg-red-50 text-red-700",
    buttonClass: "bg-red-600 hover:bg-red-700 focus-visible:ring-red-500",
  },
};

function Toast({ toast, onDismiss }) {
  const { icon: Icon, iconClass, borderClass, role, duration } = toastStyles[toast.type];

  useEffect(() => {
    const timer = window.setTimeout(() => onDismiss(toast.id), toast.duration ?? duration);
    return () => window.clearTimeout(timer);
  }, [duration, onDismiss, toast.duration, toast.id]);

  return (
    <motion.div
      layout
      role={role}
      aria-live={role === "alert" ? "assertive" : "polite"}
      aria-atomic="true"
      initial={{ opacity: 0, x: 24, scale: 0.98 }}
      animate={{ opacity: 1, x: 0, scale: 1 }}
      exit={{ opacity: 0, x: 16, scale: 0.98 }}
      className={`pointer-events-auto flex w-full items-start gap-3 rounded-xl border ${borderClass} bg-white p-4 shadow-xl shadow-slate-950/10 ring-1 ring-slate-950/5`}
    >
      <span className={`mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full ${iconClass}`}>
        <Icon aria-hidden="true" className="h-5 w-5" />
      </span>
      <p className="min-w-0 flex-1 pt-1 text-sm font-medium leading-5 text-slate-800">
        {toast.message}
      </p>
      <button
        type="button"
        onClick={() => onDismiss(toast.id)}
        aria-label="Dismiss notification"
        className="rounded-md p-1 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
      >
        <X aria-hidden="true" className="h-4 w-4" />
      </button>
    </motion.div>
  );
}

function ConfirmationDialog({ confirmation, onResolve }) {
  const dialogRef = useRef(null);
  const cancelButtonRef = useRef(null);
  const { icon: Icon, iconClass, buttonClass } = confirmationStyles[confirmation?.variant] || confirmationStyles.primary;

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return undefined;

    if (confirmation && !dialog.open) {
      dialog.showModal();
      cancelButtonRef.current?.focus();
    } else if (!confirmation && dialog.open) {
      dialog.close();
    }

    return () => {
      if (dialog.open) dialog.close();
    };
  }, [confirmation]);

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={confirmation ? `confirmation-title-${confirmation.id}` : undefined}
      aria-describedby={confirmation ? `confirmation-description-${confirmation.id}` : undefined}
      onCancel={(event) => {
        event.preventDefault();
        if (confirmation) onResolve(confirmation.id, false);
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget && confirmation) {
          onResolve(confirmation.id, false);
        }
      }}
      className="fixed inset-0 m-auto max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-lg overflow-y-auto rounded-3xl border-0 bg-transparent p-0 shadow-2xl backdrop:bg-slate-950/60 backdrop:backdrop-blur-sm"
    >
      {confirmation && (
        <motion.div
          key={confirmation.id}
          initial={{ opacity: 0, y: 12, scale: 0.98 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          className="rounded-3xl border border-slate-200 bg-white p-6 shadow-2xl sm:p-8"
        >
          <div className={`mx-auto flex h-14 w-14 items-center justify-center rounded-2xl ${iconClass}`}>
            <Icon aria-hidden="true" className="h-7 w-7" />
          </div>
          <h2
            id={`confirmation-title-${confirmation.id}`}
            className="mt-5 text-center text-xl font-bold tracking-tight text-slate-900 sm:text-2xl"
          >
            {confirmation.title || "Please confirm"}
          </h2>
          <p
            id={`confirmation-description-${confirmation.id}`}
            className="mt-3 whitespace-pre-line text-center text-sm leading-6 text-slate-600"
          >
            {confirmation.description}
          </p>
          <div className="mt-7 flex flex-col-reverse gap-3 sm:flex-row sm:justify-center">
            <button
              ref={cancelButtonRef}
              type="button"
              onClick={() => onResolve(confirmation.id, false)}
              className="min-h-11 rounded-xl border border-slate-200 px-5 py-2.5 text-sm font-semibold text-slate-700 transition hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-offset-2"
            >
              {confirmation.cancelLabel || "Cancel"}
            </button>
            <button
              type="button"
              onClick={() => onResolve(confirmation.id, true)}
              className={`min-h-11 rounded-xl px-5 py-2.5 text-sm font-semibold text-white shadow-sm transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 ${buttonClass}`}
            >
              {confirmation.confirmLabel || "Confirm"}
            </button>
          </div>
        </motion.div>
      )}
    </dialog>
  );
}

function ToastViewport({ toasts, onDismiss }) {
  return (
    <div
      aria-label="Notifications"
      className="pointer-events-none fixed inset-x-4 top-4 z-[110] mx-auto flex max-w-sm flex-col gap-3 sm:right-6 sm:left-auto sm:mx-0"
    >
      <AnimatePresence initial={false}>
        {toasts.map((toast) => (
          <Toast key={toast.id} toast={toast} onDismiss={onDismiss} />
        ))}
      </AnimatePresence>
    </div>
  );
}

export function ToastProvider({ children }) {
  const [toasts, setToasts] = useState([]);
  const [confirmations, setConfirmations] = useState([]);
  const [toastContainer, setToastContainer] = useState(null);
  const nextId = useRef(0);
  const nextConfirmationId = useRef(0);
  const confirmationResolvers = useRef(new Map());

  const notify = useCallback((message, { type = "success", duration } = {}) => {
    if (!message) return;
    const id = nextId.current + 1;
    nextId.current = id;
    setToasts((current) => [...current.slice(-3), { id, message, type, duration }]);
  }, []);

  const dismiss = useCallback((id) => {
    setToasts((current) => current.filter((toast) => toast.id !== id));
  }, []);

  const registerToastContainer = useCallback((element) => {
    setToastContainer(element);
  }, []);

  const confirm = useCallback((options) => new Promise((resolve) => {
    const id = nextConfirmationId.current + 1;
    nextConfirmationId.current = id;
    confirmationResolvers.current.set(id, resolve);
    setConfirmations((current) => [...current, { id, ...options }]);
  }), []);

  const resolveConfirmation = useCallback((id, accepted) => {
    const resolve = confirmationResolvers.current.get(id);
    if (!resolve) return;
    confirmationResolvers.current.delete(id);
    resolve(accepted);
    setConfirmations((current) => current.filter((confirmation) => confirmation.id !== id));
  }, []);

  const viewport = <ToastViewport toasts={toasts} onDismiss={dismiss} />;

  return (
    <ToastContext.Provider value={{ notify, registerToastContainer, confirm }}>
      {children}
      {toastContainer ? createPortal(viewport, toastContainer) : viewport}
      <ConfirmationDialog confirmation={confirmations[0]} onResolve={resolveConfirmation} />
    </ToastContext.Provider>
  );
}

// eslint-disable-next-line react-refresh/only-export-components
export function useToast() {
  const context = useContext(ToastContext);
  if (!context) throw new Error("useToast must be used within a ToastProvider.");
  return context;
}

// eslint-disable-next-line react-refresh/only-export-components
export function useConfirm() {
  const context = useContext(ToastContext);
  if (!context) throw new Error("useConfirm must be used within a ToastProvider.");
  return context.confirm;
}
