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
  const [toastContainer, setToastContainer] = useState(null);
  const nextId = useRef(0);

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

  const viewport = <ToastViewport toasts={toasts} onDismiss={dismiss} />;

  return (
    <ToastContext.Provider value={{ notify, registerToastContainer }}>
      {children}
      {toastContainer ? createPortal(viewport, toastContainer) : viewport}
    </ToastContext.Provider>
  );
}

// eslint-disable-next-line react-refresh/only-export-components
export function useToast() {
  const context = useContext(ToastContext);
  if (!context) throw new Error("useToast must be used within a ToastProvider.");
  return context;
}
