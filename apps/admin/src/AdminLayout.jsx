import { useEffect, useRef, useState } from "react";
import {
  BriefcaseBusiness,
  ExternalLink,
  LayoutDashboard,
  LogOut,
  Menu,
  MessageSquareText,
  PanelsTopLeft,
  X,
} from "lucide-react";
import { Link } from "react-router-dom";

const navigationItems = [
  {
    id: "overview",
    label: "Overview",
    description: "Admin workspace summary",
    icon: LayoutDashboard,
  },
  {
    id: "reviews",
    label: "Reviews",
    description: "Manage portfolio feedback",
    icon: MessageSquareText,
  },
  {
    id: "portfolio-content",
    label: "Portfolio Content",
    description: "Manage public site content",
    icon: PanelsTopLeft,
  },
  {
    id: "career-agent",
    label: "Career Agent",
    description: "Policy and safety controls",
    icon: BriefcaseBusiness,
  },
];

function SidebarContent({ activeSection, onNavigate, onLogout, closeMobile }) {
  return (
    <div className="flex h-full flex-col">
      <div className="flex h-20 items-center gap-3 border-b border-slate-800 px-6">
        <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-blue-500 to-indigo-500 text-white shadow-lg shadow-blue-950/30">
          <LayoutDashboard className="h-5 w-5" />
        </div>
        <div>
          <p className="font-bold tracking-tight text-white">Portfolio Admin</p>
          <p className="text-xs text-slate-400">Control center</p>
        </div>
      </div>

      <nav aria-label="Admin navigation" className="min-h-0 flex-1 space-y-2 overflow-y-auto px-3 py-6">
        <p className="px-3 pb-2 text-[11px] font-bold uppercase tracking-[0.16em] text-slate-500">
          Workspace
        </p>
        {navigationItems.map((item) => {
          const { id, label, description, icon: Icon } = item;
          const isActive = activeSection === id;
          return (
            <button
              key={id}
              type="button"
              aria-current={isActive ? "page" : undefined}
              onClick={() => {
                onNavigate(id);
                closeMobile();
              }}
              className={`group flex w-full items-center gap-3 rounded-xl px-3 py-3 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400 ${
                isActive
                  ? "bg-blue-600 text-white shadow-lg shadow-blue-950/30"
                  : "text-slate-300 hover:bg-slate-800 hover:text-white"
              }`}
            >
              <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg ${
                isActive ? "bg-white/15" : "bg-slate-800 group-hover:bg-slate-700"
              }`}>
                <Icon className="h-[18px] w-[18px]" />
              </span>
              <span className="min-w-0">
                <span className="block text-sm font-semibold">{label}</span>
                <span className={`mt-0.5 block truncate text-xs ${
                  isActive ? "text-blue-100" : "text-slate-500 group-hover:text-slate-400"
                }`}>
                  {description}
                </span>
              </span>
            </button>
          );
        })}
      </nav>

      <div className="shrink-0 space-y-3 border-t border-slate-800 p-4">
        <div className="rounded-xl border border-amber-400/20 bg-amber-400/10 p-3">
          <p className="text-xs font-semibold text-amber-200">Agent setup</p>
          <p className="mt-1 text-xs leading-5 text-slate-400">
            Greenhouse discovery is available; application submission is not enabled.
          </p>
        </div>
        <p className="px-3 pt-1 text-[11px] font-bold uppercase tracking-[0.16em] text-slate-500">
          Quick links
        </p>
        <Link
          to="/"
          onClick={closeMobile}
          className="flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium text-slate-300 transition-colors hover:bg-slate-800 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400"
        >
          <ExternalLink className="h-4 w-4" />
          View portfolio
        </Link>
        <Link
          to="/review"
          onClick={closeMobile}
          className="flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium text-slate-300 transition-colors hover:bg-slate-800 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400"
        >
          <ExternalLink className="h-4 w-4" />
          View public reviews
        </Link>
        <button
          type="button"
          onClick={() => {
            closeMobile();
            onLogout();
          }}
          className="flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium text-slate-300 transition-colors hover:bg-red-500/10 hover:text-red-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-400"
        >
          <LogOut className="h-4 w-4" />
          Sign out
        </button>
      </div>
    </div>
  );
}

export default function AdminLayout({
  activeSection,
  onNavigate,
  onLogout,
  children,
}) {
  const [mobileOpen, setMobileOpen] = useState(false);
  const [isDesktop, setIsDesktop] = useState(
    () => window.matchMedia("(min-width: 1024px)").matches,
  );
  const mobileDialogRef = useRef(null);
  const menuButtonRef = useRef(null);
  const activeItem = navigationItems.find((item) => item.id === activeSection);

  useEffect(() => {
    const desktopViewport = window.matchMedia("(min-width: 1024px)");
    const updateViewport = (event) => {
      setIsDesktop(event.matches);
      if (event.matches) setMobileOpen(false);
    };

    desktopViewport.addEventListener("change", updateViewport);
    return () => desktopViewport.removeEventListener("change", updateViewport);
  }, []);

  useEffect(() => {
    const dialog = mobileDialogRef.current;
    if (!dialog) return;

    if (dialog.open) dialog.close();
    if (isDesktop) {
      dialog.show();
    } else if (mobileOpen) {
      dialog.showModal();
    }
  }, [isDesktop, mobileOpen]);

  const closeMobile = () => {
    if (isDesktop || !mobileOpen) return;
    setMobileOpen(false);
    requestAnimationFrame(() => menuButtonRef.current?.focus());
  };

  return (
    <div className="min-h-screen bg-slate-100 text-slate-900">
      <dialog
        ref={mobileDialogRef}
        id="admin-primary-navigation"
        aria-label="Primary admin sidebar"
        onClose={() => setMobileOpen(false)}
        onClick={(event) => {
          if (event.target === mobileDialogRef.current) closeMobile();
        }}
        className="fixed inset-y-0 left-0 z-30 m-0 h-dvh max-h-none w-[min(20rem,85vw)] max-w-none border-0 bg-slate-950 p-0 text-white shadow-2xl backdrop:bg-slate-950/60 lg:w-64 lg:border-r lg:border-slate-800"
      >
        <div className="flex h-full flex-col">
          <div className="flex justify-end px-3 pt-3 lg:hidden">
            <button
              type="button"
              onClick={closeMobile}
              aria-label="Close admin navigation"
              className="rounded-lg p-2 text-slate-300 hover:bg-slate-800 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
          <div className="min-h-0 flex-1">
            <SidebarContent
              activeSection={activeSection}
              onNavigate={onNavigate}
              onLogout={onLogout}
              closeMobile={closeMobile}
            />
          </div>
        </div>
      </dialog>

      <div className="min-h-screen lg:pl-64">
        <header className="sticky top-0 z-20 border-b border-slate-200 bg-white/90 backdrop-blur-md">
          <div className="flex h-16 items-center gap-3 px-4 sm:px-6 lg:px-8">
            <button
              ref={menuButtonRef}
              type="button"
              aria-label="Open admin navigation"
              aria-haspopup="dialog"
              aria-expanded={mobileOpen}
              aria-controls="admin-primary-navigation"
              onClick={() => setMobileOpen(true)}
              className="rounded-lg p-2 text-slate-700 hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 lg:hidden"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-bold text-slate-900">
                {activeItem?.label || "Admin"}
              </p>
              <p className="hidden text-xs text-slate-500 sm:block">
                Julius Dagana · Administration
              </p>
            </div>
            <span className="hidden items-center gap-2 rounded-full bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-700 sm:inline-flex">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
              Admin authenticated
            </span>
          </div>
        </header>

        <div className="mx-auto w-full max-w-[1600px] px-4 py-6 sm:px-6 sm:py-8 lg:px-8">
          {children}
        </div>
      </div>
    </div>
  );
}
