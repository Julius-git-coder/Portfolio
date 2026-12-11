import { useEffect, useRef, useState } from "react";
import { adminApi } from "./api.js";
import { prepareImageForUpload } from "./imageUpload.js";
import { Plus, X } from "lucide-react";
import { useConfirm, useToast } from "./ToastProvider.jsx";

const sections = [
  ["projects", "Projects"],
  ["experience", "Work experience"],
  ["skills", "Skills"],
  ["about-profile", "About page profile details"],
  ["about-journey", "About page journey"],
  ["about-values", "About page values"],
  ["about-interests", "About page interests"],
  ["contact-info", "Contact details"],
  ["social-links", "Social links"],
  ["home", "Homepage content"],
  ["home-stats", "Homepage statistics"],
  ["about-stats", "About page statistics"],
  ["skills-stats", "Skills page statistics"],
  ["experience-stats", "Experience page statistics"],
];

const emptyContent = {
  projects: { title: "", description: "", image: "", link: "", gitLink: "", tech: [], gradient: "from-blue-600 to-purple-600", type: "Web App", category: "featured" },
  experience: { year: "", title: "", company: "", description: "", skills: [], gradient: "from-blue-600 to-indigo-600" },
  skills: { name: "", icon: "", level: "", description: "", experience: "", projects: [], color: "blue", category: "frontend" },
  "about-profile": { label: "", value: "" },
  "about-journey": { year: "", title: "", description: "" },
  "about-values": { title: "", description: "", gradient: "from-blue-500 to-indigo-500" },
  "about-interests": { title: "", description: "", color: "blue" },
  "contact-info": { title: "", value: "", link: "" },
  "social-links": { name: "", url: "", gradient: "from-blue-600 to-blue-400" },
  home: { eyebrow: "", name: "", title: "", description: "", primaryAction: "", secondaryAction: "" },
  "home-stats": { value: "", label: "", gradient: "from-blue-600 to-blue-400" },
  "about-stats": { value: "", label: "", color: "text-blue-400" },
  "skills-stats": { label: "", value: "", color: "blue" },
  "experience-stats": { label: "", value: "", color: "text-blue-400" },
};

const fieldsBySection = {
  projects: [
    ["title", "Project title"], ["description", "Description", "textarea"],
    ["image", "Project image", "image"], ["link", "Live project URL"], ["gitLink", "Source code URL"],
    ["tech", "Technologies (comma separated)", "list"], ["type", "Project type"],
    ["category", "Category", "select", ["featured", "client"]],
    ["gradient", "Accent color", "color"],
  ],
  experience: [
    ["year", "Date range"], ["title", "Role title"], ["company", "Company"],
    ["description", "Description", "textarea"], ["skills", "Technologies (comma separated)", "list"],
    ["gradient", "Accent color", "color"],
  ],
  skills: [
    ["name", "Skill name"], ["icon", "Skill icon", "image"], ["level", "Level"],
    ["description", "Description", "textarea"], ["experience", "Experience"],
    ["projects", "Related projects (comma separated)", "list"],
    ["category", "Category", "select", ["frontend", "backend", "ai", "devops"]],
    ["color", "Color theme"],
  ],
  "about-profile": [["label", "Label"], ["value", "Value"]],
  "about-journey": [["year", "Year"], ["title", "Title"], ["description", "Description", "textarea"]],
  "about-values": [["title", "Value title"], ["description", "Description", "textarea"], ["gradient", "Accent color", "color"]],
  "about-interests": [["title", "Interest"], ["description", "Description", "textarea"], ["color", "Color theme"]],
  "contact-info": [["title", "Contact type"], ["value", "Display value"], ["link", "Link (optional)"], ["color", "Color theme"]],
  "social-links": [["name", "Network"], ["url", "Profile URL"], ["gradient", "Accent color", "color"]],
  home: [
    ["eyebrow", "Availability label"], ["name", "Display name"], ["title", "Headline"],
    ["description", "Introduction", "textarea"], ["primaryAction", "Primary button label"],
    ["secondaryAction", "Secondary button label"],
  ],
  "home-stats": [["value", "Value"], ["label", "Label"], ["gradient", "Accent color", "color"]],
  "about-stats": [["value", "Value"], ["label", "Label"], ["color", "Tailwind text color"]],
  "skills-stats": [["label", "Label"], ["value", "Value"], ["color", "Color theme"]],
  "experience-stats": [["label", "Label"], ["value", "Value"], ["color", "Tailwind text color"]],
};

const sectionLabel = (section) => sections.find(([key]) => key === section)?.[1] || section;
const legacyGradientColors = {
  amber: "#f59e0b",
  blue: "#2563eb",
  cyan: "#06b6d4",
  emerald: "#059669",
  gray: "#4b5563",
  green: "#16a34a",
  indigo: "#4f46e5",
  orange: "#f97316",
  pink: "#ec4899",
  purple: "#9333ea",
  sky: "#0284c7",
  slate: "#475569",
  teal: "#0d9488",
};
const pickerColor = (value) => {
  if (/^#[\da-f]{6}$/i.test(value || "")) return value;
  const colorName = value?.match(/(?:^|\s)from-([a-z]+)-\d+/)?.[1];
  return legacyGradientColors[colorName] || "#2563eb";
};

export default function PortfolioContentManager() {
  const [section, setSection] = useState("projects");
  const [items, setItems] = useState([]);
  const [editingId, setEditingId] = useState(null);
  const [slug, setSlug] = useState("");
  const [sortOrder, setSortOrder] = useState("0");
  const [content, setContent] = useState(emptyContent.projects);
  const [isPublished, setIsPublished] = useState(true);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [isUploadingImage, setIsUploadingImage] = useState(false);
  const [isFormOpen, setIsFormOpen] = useState(false);
  const formDialogRef = useRef(null);
  const toastContainerRef = useRef(null);
  const confirm = useConfirm();
  const { notify, registerToastContainer } = useToast();

  useEffect(() => {
    let active = true;
    adminApi(`/admin/portfolio-content?section=${encodeURIComponent(section)}`)
      .then((response) => {
        if (!active) return;
        if (response.items.length > 0) {
          setItems(response.items);
          return;
        }

        return import("./portfolioContentDefaults.js")
          .then(({ getDefaultPortfolioItems }) => {
            const defaults = getDefaultPortfolioItems(section);
            if (defaults.length === 0) {
              setItems([]);
              return null;
            }
            return adminApi("/admin/portfolio-content/bootstrap", {
              method: "POST",
              body: { section, items: defaults },
            });
          })
          .then(async (bootstrapResponse) => {
            if (!bootstrapResponse) return;
            if (active) {
              setItems(bootstrapResponse.items);
              return;
            }
          })
          .catch(async (requestError) => {
            if (requestError.status === 409) {
              const latest = await adminApi(`/admin/portfolio-content?section=${encodeURIComponent(section)}`);
              if (active) setItems(latest.items);
              return;
            }
            throw requestError;
          });
      })
      .catch((requestError) => {
        if (active) notify(requestError.message || "Could not load portfolio content.", { type: "error" });
      })
      .finally(() => {
        if (active) setIsLoading(false);
      });
    setEditingId(null);
    setSlug("");
    setContent(emptyContent[section]);
    setIsPublished(true);
    setSortOrder("0");
    return () => {
      active = false;
    };
  }, [notify, section]);

  useEffect(() => {
    const dialog = formDialogRef.current;
    if (isFormOpen && dialog && !dialog.open) dialog.showModal();
  }, [isFormOpen]);

  useEffect(() => {
    registerToastContainer(isFormOpen ? toastContainerRef.current : null);
    return () => registerToastContainer(null);
  }, [isFormOpen, registerToastContainer]);

  const resetForm = () => {
    setEditingId(null);
    setSlug("");
    setSortOrder("0");
    setIsPublished(true);
    setContent(emptyContent[section]);
  };

  const openCreateForm = () => {
    resetForm();
    setIsFormOpen(true);
  };

  const closeForm = () => {
    if (isSaving || isUploadingImage) return;
    if (formDialogRef.current?.open) formDialogRef.current.close();
    setIsFormOpen(false);
    resetForm();
  };

  const editItem = (item) => {
    setEditingId(item.id);
    setSlug(item.slug);
    setSortOrder(String(item.sort_order));
    setIsPublished(item.is_published);
    setContent({
      ...item.content,
      ...(item.content.gradient ? { gradient: pickerColor(item.content.gradient) } : {}),
    });
    setIsFormOpen(true);
  };

  const saveItem = async (event) => {
    event.preventDefault();

    setIsSaving(true);
    try {
      const body = {
        section,
        slug: slug.trim(),
        sort_order: Number(sortOrder),
        is_published: isPublished,
        content,
      };
      const response = await adminApi(
        editingId ? `/admin/portfolio-content/${editingId}` : "/admin/portfolio-content",
        { method: editingId ? "PATCH" : "POST", body },
      );
      if (editingId) {
        setItems((current) => current.map((item) => item.id === editingId ? response.item : item));
        notify("Portfolio content updated.");
      } else {
        setItems((current) => [...current, response.item].sort((a, b) => a.sort_order - b.sort_order));
        notify("Portfolio content created.");
      }
      resetForm();
      setIsFormOpen(false);
    } catch (requestError) {
      notify(requestError.message || "Could not save portfolio content.", { type: "error" });
    } finally {
      setIsSaving(false);
    }
  };

  const uploadContentImage = async (event, fieldKey, fieldLabel) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;

    setIsUploadingImage(true);
    try {
      const uploadFile = await prepareImageForUpload(file);
      const body = new FormData();
      body.set("file", uploadFile);
      const response = await adminApi("/admin/portfolio-content/images", {
        method: "POST",
        body,
      });
      setContent((current) => ({ ...current, [fieldKey]: response.image.url }));
      notify(
        `${fieldLabel} uploaded${uploadFile !== file ? " and optimized" : ""}. Save this item to publish it.`,
      );
    } catch (requestError) {
      notify(requestError.message || `Could not upload the ${fieldLabel.toLowerCase()}.`, { type: "error" });
    } finally {
      setIsUploadingImage(false);
    }
  };

  const deleteItem = async (item) => {
    if (!await confirm({
      title: "Remove this portfolio item?",
      description: `"${item.slug}" will be removed from ${sectionLabel(section)}.`,
      confirmLabel: "Remove item",
      variant: "danger",
    })) return;

    try {
      await adminApi(`/admin/portfolio-content/${item.id}`, { method: "DELETE" });
      setItems((current) => current.filter((entry) => entry.id !== item.id));
      if (editingId === item.id) resetForm();
      notify("Portfolio content deleted.");
    } catch (requestError) {
      notify(requestError.message || "Could not delete portfolio content.", { type: "error" });
    }
  };

  return (
    <main className="mx-auto w-full max-w-7xl space-y-6 pt-2">
      <header>
        <h1 className="text-3xl font-extrabold tracking-tight text-gray-900">Portfolio Content</h1>
        <p className="mt-1 max-w-3xl text-sm leading-6 text-gray-600">
          Add, edit, publish, and remove public portfolio content. Published items update the
          corresponding public section while the existing design remains unchanged.
        </p>
      </header>

      <label className="block max-w-sm space-y-1.5">
        <span className="text-sm font-semibold">Content section</span>
        <select
          value={section}
          onChange={(event) => {
            setIsLoading(true);
            setSection(event.target.value);
          }}
          className="w-full rounded-lg border border-gray-300 bg-white px-3 py-2.5"
        >
          {sections.map(([key, label]) => <option key={key} value={key}>{label}</option>)}
        </select>
      </label>

      <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="flex flex-col gap-3 border-b border-slate-200 px-5 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-6">
          <div>
            <h2 className="text-lg font-bold text-slate-900">{sectionLabel(section)}</h2>
            <p className="mt-1 text-sm text-slate-500">
              {items.length} {items.length === 1 ? "item" : "items"} · Manage what appears on your public portfolio
            </p>
          </div>
          <button
            type="button"
            onClick={openCreateForm}
            className="inline-flex items-center justify-center gap-2 rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-bold text-white shadow-sm transition hover:bg-blue-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-offset-2"
          >
            <Plus className="h-4 w-4" />
            Add item
          </button>
        </div>
        <div className="p-4 sm:p-6">
          {isLoading ? (
            <p role="status" className="rounded-xl bg-slate-50 p-5 text-sm text-slate-600">Loading content…</p>
          ) : items.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50 px-6 py-10 text-center">
              <p className="font-semibold text-slate-900">No content in this section yet</p>
              <p className="mt-1 text-sm text-slate-500">
                Add an item to start managing this section of your public portfolio.
              </p>
            </div>
          ) : (
            <ul className="space-y-3">
              {items.map((item) => (
                <li key={item.id} className="flex flex-col gap-4 rounded-xl border border-slate-200 bg-white p-4 transition hover:border-slate-300 hover:shadow-sm sm:flex-row sm:items-center sm:justify-between">
                  <div className="min-w-0">
                    <p className="break-all font-semibold text-slate-900">{item.slug}</p>
                    <p className="mt-1 text-xs text-slate-500">
                      Order {item.sort_order} · <span className={item.is_published ? "font-semibold text-emerald-700" : "font-semibold text-amber-700"}>{item.is_published ? "Published" : "Draft"}</span>
                    </p>
                    <p className="mt-2 line-clamp-2 text-sm text-slate-600">
                      {item.content.title || item.content.name || item.content.label || item.content.description || "No title field"}
                    </p>
                  </div>
                  <div className="flex shrink-0 gap-2">
                    <button type="button" onClick={() => editItem(item)} className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-semibold text-slate-700 transition hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500">
                      Edit
                    </button>
                    <button type="button" onClick={() => deleteItem(item)} className="rounded-lg border border-red-200 px-3 py-2 text-sm font-semibold text-red-700 transition hover:bg-red-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-500">
                      Delete
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>

      {isFormOpen && (
        <dialog
          ref={formDialogRef}
          aria-labelledby="portfolio-content-form-title"
          aria-describedby="portfolio-content-form-description"
          onClose={() => setIsFormOpen(false)}
          onCancel={(event) => {
            event.preventDefault();
            closeForm();
          }}
          onClick={(event) => {
            if (event.target === formDialogRef.current) closeForm();
          }}
          className="fixed inset-0 m-auto max-h-[min(90dvh,52rem)] w-[min(48rem,calc(100%-2rem))] max-w-none overflow-visible rounded-2xl border border-slate-200 bg-white p-0 text-slate-900 shadow-2xl backdrop:bg-slate-950/50 backdrop:backdrop-blur-sm"
        >
        <div ref={toastContainerRef} />
        <form onSubmit={saveItem} className="flex max-h-[min(90dvh,52rem)] flex-col overflow-hidden rounded-2xl">
          <div className="flex shrink-0 items-start justify-between gap-4 border-b border-slate-200 px-6 py-5">
            <div>
              <p className="text-xs font-bold uppercase tracking-[0.14em] text-blue-700">
                {sectionLabel(section)}
              </p>
              <h2 id="portfolio-content-form-title" className="mt-1 text-xl font-bold tracking-tight text-slate-900">
                {editingId ? "Edit item" : "Create new item"}
              </h2>
              <p id="portfolio-content-form-description" className="mt-1 text-sm text-slate-500">
                {editingId ? "Update the content and publishing settings for this item." : "Add content to this section of your public portfolio."}
              </p>
            </div>
            <button
              type="button"
              onClick={closeForm}
              disabled={isSaving || isUploadingImage}
              aria-label="Close editor"
              className="shrink-0 rounded-lg p-2 text-slate-500 transition hover:bg-slate-100 hover:text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 disabled:opacity-50"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
          <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-6 py-5">
            <label className="block space-y-1.5">
            <span className="text-sm font-semibold">Slug</span>
            <input
              required
              pattern="[a-z0-9]+(?:-[a-z0-9]+)*"
              maxLength={160}
              value={slug}
              onChange={(event) => setSlug(event.target.value)}
              readOnly={Boolean(editingId)}
              placeholder="project-name"
              className="w-full rounded-lg border border-gray-300 px-3 py-2.5 read-only:bg-gray-50"
            />
            <span className="block text-xs text-gray-500">
              {editingId ? "The ID is fixed so edits update this item instead of creating a duplicate." : "Lowercase letters, numbers, and hyphens only."}
            </span>
            </label>
            <label className="block space-y-1.5">
            <span className="text-sm font-semibold">Display order</span>
            <input
              required
              type="number"
              min="0"
              max="100000"
              value={sortOrder}
              onChange={(event) => setSortOrder(event.target.value)}
              className="w-full rounded-lg border border-gray-300 px-3 py-2.5"
            />
            </label>
            <label className="flex items-center gap-2 text-sm font-medium">
            <input type="checkbox" checked={isPublished} onChange={(event) => setIsPublished(event.target.checked)} />
            Published on the public portfolio
            </label>
            {fieldsBySection[section].map(([key, label, type, options]) => (
            <label key={key} className="block space-y-1.5">
              <span className="text-sm font-semibold">{label}</span>
              {type === "select" ? (
                <select
                  value={content[key] ?? ""}
                  onChange={(event) => setContent((current) => ({ ...current, [key]: event.target.value }))}
                  className="w-full rounded-lg border border-gray-300 bg-white px-3 py-2.5"
                >
                  {options.map((option) => <option key={option} value={option}>{option}</option>)}
                </select>
              ) : type === "image" ? (
                <div className="space-y-3">
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp"
                    onChange={(event) => uploadContentImage(event, key, label)}
                    disabled={isUploadingImage}
                    className="block w-full text-sm file:mr-3 file:rounded-lg file:border-0 file:bg-blue-50 file:px-4 file:py-2 file:font-semibold file:text-blue-700 hover:file:bg-blue-100 disabled:opacity-50"
                  />
                  <p className="text-xs text-gray-500">
                    JPEG, PNG, or WebP. Images over 4 MB or 4000 pixels wide/tall are optimized automatically.
                  </p>
                  {content[key] && (
                    <img
                      src={content[key]}
                      alt={`${label} preview`}
                      className="max-h-48 w-full rounded-lg border border-gray-200 object-contain"
                    />
                  )}
                  {content[key] && (
                    <button
                      type="button"
                      onClick={() => setContent((current) => ({ ...current, [key]: "" }))}
                      className="text-sm font-semibold text-red-700 hover:underline"
                    >
                      Remove {label.toLowerCase()} from this item
                    </button>
                  )}
                </div>
              ) : type === "color" ? (
                <input
                  type="color"
                  value={pickerColor(content[key])}
                  onChange={(event) => setContent((current) => ({ ...current, [key]: event.target.value }))}
                  className="h-11 w-20 cursor-pointer rounded-lg border border-gray-300 bg-white p-1"
                />
              ) : type === "textarea" ? (
                <textarea
                  rows={4}
                  value={content[key] ?? ""}
                  onChange={(event) => setContent((current) => ({ ...current, [key]: event.target.value }))}
                  className="w-full rounded-lg border border-gray-300 px-3 py-2.5"
                />
              ) : (
                <input
                  value={Array.isArray(content[key]) ? content[key].join(", ") : content[key] ?? ""}
                  onChange={(event) => setContent((current) => ({
                    ...current,
                    [key]: type === "list"
                      ? event.target.value.split(",").map((value) => value.trim()).filter(Boolean)
                      : event.target.value,
                  }))}
                  className="w-full rounded-lg border border-gray-300 px-3 py-2.5"
                />
              )}
            </label>
            ))}
          </div>
          <div className="flex shrink-0 justify-end gap-2 border-t border-slate-200 bg-slate-50 px-6 py-4">
            <button type="button" onClick={closeForm} disabled={isSaving || isUploadingImage} className="rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 transition hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 disabled:opacity-50">
              Cancel
            </button>
            <button type="submit" disabled={isSaving || isUploadingImage} className="rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-bold text-white shadow-sm transition hover:bg-blue-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-offset-2 disabled:opacity-50">
              {isUploadingImage ? "Processing image…" : isSaving ? "Saving…" : editingId ? "Save changes" : "Create item"}
            </button>
          </div>
        </form>
        </dialog>
      )}
    </main>
  );
}
