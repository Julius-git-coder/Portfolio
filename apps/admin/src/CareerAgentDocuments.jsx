import { useEffect, useRef, useState } from "react";
import { Download, Eye, FileText, LoaderCircle, Sparkles, Trash2, Upload } from "lucide-react";
import { adminApi } from "./api.js";
import { useConfirm, useToast } from "./ToastProvider.jsx";

const formatBytes = (bytes) => {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
};

const formatDate = (date) => new Date(date).toLocaleString();

export default function CareerAgentDocuments() {
  const [documents, setDocuments] = useState([]);
  const [storageMode, setStorageMode] = useState(null);
  const [storageReady, setStorageReady] = useState(false);
  const [name, setName] = useState("");
  const [file, setFile] = useState(null);
  const [extraction, setExtraction] = useState(null);
  const [skillDraft, setSkillDraft] = useState("");
  const [extractingDocumentId, setExtractingDocumentId] = useState(null);
  const [creatingSuggestionsForId, setCreatingSuggestionsForId] = useState(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isUploading, setIsUploading] = useState(false);
  const [isSavingPreviewSkill, setIsSavingPreviewSkill] = useState(false);
  const fileInputRef = useRef(null);
  const confirm = useConfirm();
  const { notify } = useToast();

  const loadDocuments = async () => {
    const response = await adminApi("/admin/career-agent/cvs");
    setDocuments(response.documents);
    setStorageMode(response.storage_mode);
    setStorageReady(true);
  };

  useEffect(() => {
    let active = true;
    adminApi("/admin/career-agent/cvs")
      .then((response) => {
        if (!active) return;
        setDocuments(response.documents);
        setStorageMode(response.storage_mode);
        setStorageReady(true);
      })
      .catch((requestError) => {
        if (active) {
          setStorageReady(false);
          notify(requestError.message || "Could not load CV documents.", { type: "error" });
        }
      })
      .finally(() => {
        if (active) setIsLoading(false);
      });

    return () => {
      active = false;
    };
  }, [notify]);

  const uploadDocument = async (event) => {
    event.preventDefault();
    if (!file) {
      notify("Choose a PDF or DOCX file to upload.", { type: "error" });
      return;
    }

    setIsUploading(true);
    const body = new FormData();
    body.set("name", name);
    body.set("file", file);

    try {
      await adminApi("/admin/career-agent/cvs", { method: "POST", body });
      window.dispatchEvent(new Event("career-agent:cvs-updated"));
      setName("");
      setFile(null);
      if (fileInputRef.current) fileInputRef.current.value = "";
      try {
        await loadDocuments();
        window.dispatchEvent(new Event("career-agent:cvs-updated"));
        notify("CV uploaded and encrypted for private storage.");
      } catch (refreshError) {
        setStorageReady(false);
        notify(`CV uploaded, but the document list could not be refreshed: ${refreshError.message}`, { type: "error" });
      }
    } catch (requestError) {
      if (requestError.status === 503) setStorageReady(false);
      notify(requestError.message || "Could not upload this CV.", { type: "error" });
    } finally {
      setIsUploading(false);
    }
  };

  const deleteDocument = async (document) => {
    if (!await confirm({
      title: "Permanently delete this CV?",
      description: `"${document.name}" and all facts linked to this CV will be deleted. This cannot be undone.`,
      confirmLabel: "Delete CV",
      variant: "danger",
    })) return;

    try {
      await adminApi(`/admin/career-agent/cvs/${document.id}`, { method: "DELETE" });
      window.dispatchEvent(new Event("career-agent:cvs-updated"));
      window.dispatchEvent(new Event("career-agent:profile-facts-updated"));
      if (extraction?.document_id === document.id) {
        setExtraction(null);
        setSkillDraft("");
      }
      try {
        await loadDocuments();
        notify("CV document deleted.");
      } catch (refreshError) {
        setStorageReady(false);
        notify(`CV deleted, but the document list could not be refreshed: ${refreshError.message}`, { type: "error" });
      }
    } catch (requestError) {
      if (requestError.status === 503) setStorageReady(false);
      notify(requestError.message || "Could not delete this CV.", { type: "error" });
    }
  };

  const extractDocumentText = async (document) => {
    setExtractingDocumentId(document.id);
    setExtraction(null);

    try {
      const response = await adminApi(`/admin/career-agent/cvs/${document.id}/extract`, {
        method: "POST",
      });
      setSkillDraft("");
      setExtraction({ ...response, document_name: document.name });
    } catch (requestError) {
      if (requestError.status === 503) setStorageReady(false);
      notify(requestError.message || "Could not extract text from this CV.", { type: "error" });
    } finally {
      setExtractingDocumentId(null);
    }
  };

  const createProfileSuggestions = async (document) => {
    setCreatingSuggestionsForId(document.id);
    try {
      const response = await adminApi(`/admin/career-agent/cvs/${document.id}/suggestions`, {
        method: "POST",
      });
      window.dispatchEvent(new Event("career-agent:profile-skills-updated"));
      window.dispatchEvent(new Event("career-agent:profile-facts-updated"));

      const count = response.facts_added + response.skills_added;
      const summary = count === 0
        ? response.duplicates_skipped > 0
          ? `All ${response.duplicates_skipped} detected suggestion(s) already exist.`
          : "No suggestions were recognized. Check that the CV has readable text and standard section headings."
        : `Created ${response.facts_added} fact and ${response.skills_added} skill suggestion(s); ${response.duplicates_skipped} duplicate(s) skipped.`;
      const truncation = response.truncated
        ? " Extraction reached its text limit, so only partial CV content was considered."
        : "";
      notify(`${summary} All suggestions remain unverified; review them against the original CV.${truncation}`);
    } catch (requestError) {
      if (requestError.status === 503) setStorageReady(false);
      notify(requestError.message || "Could not create local CV suggestions.", { type: "error" });
    } finally {
      setCreatingSuggestionsForId(null);
    }
  };

  const addPreviewSkill = async (event) => {
    event.preventDefault();
    if (!extraction || !skillDraft.trim()) return;

    setIsSavingPreviewSkill(true);
    try {
      const response = await adminApi("/admin/career-agent/profile/skills", {
        method: "POST",
        body: {
          skill: skillDraft.trim(),
          evidence_note: `CV document ${extraction.document_id}; manually reviewed text preview.`,
        },
      });
      setSkillDraft("");
      notify(
        `${response.skill.skill} was added as unverified. Verify it in Profile skills before matching can use it.`,
      );
      window.dispatchEvent(new Event("career-agent:profile-skills-updated"));
    } catch (requestError) {
      notify(requestError.message || "Could not add that unverified profile skill.", { type: "error" });
    } finally {
      setIsSavingPreviewSkill(false);
    }
  };

  return (
    <section aria-labelledby="career-agent-cvs-title" className="space-y-5 rounded-2xl border border-gray-200 bg-white p-5 shadow-sm sm:p-7">
      <div>
        <h2 id="career-agent-cvs-title" className="text-xl font-bold">Private CV documents</h2>
        <p className="mt-1 text-sm leading-6 text-gray-600">
          Upload PDF or DOCX files up to 4 MB. Files are encrypted by the API before storage,
          are never publicly linked, and are never submitted to employers. You can request a
          local text preview or create unverified suggestions using local section-heading rules;
          raw extracted text is not persisted or sent to external services. CV files
          and records are permanently deleted after the configured retention period (30 days by default).
          DOCX extraction briefly uses a restricted temporary file on the API, which is deleted after parsing.
        </p>
      </div>

      {storageMode === "development_local" && (
        <p className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm leading-6 text-amber-950">
          This environment uses the encrypted local development disk. Production CV storage is
          disabled until a private object-storage disk is configured.
        </p>
      )}

      <form onSubmit={uploadDocument} className="grid gap-4 rounded-xl border border-gray-200 bg-gray-50 p-4 sm:grid-cols-2">
        <label className="space-y-2">
          <span className="block text-sm font-semibold text-gray-800">Document name</span>
          <input
            type="text"
            required
            maxLength={100}
            value={name}
            onChange={(event) => setName(event.target.value)}
            placeholder="e.g. Backend Engineer CV"
            className="w-full rounded-lg border border-gray-300 bg-white px-3 py-2.5 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-100"
          />
        </label>
        <label className="space-y-2">
          <span className="block text-sm font-semibold text-gray-800">CV file</span>
          <input
            ref={fileInputRef}
            type="file"
            accept=".pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
            required
            onChange={(event) => setFile(event.target.files?.[0] || null)}
            className="block w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm file:mr-3 file:rounded-md file:border-0 file:bg-blue-50 file:px-3 file:py-2 file:font-semibold file:text-blue-700"
          />
        </label>
        <div className="sm:col-span-2">
          <button
            type="submit"
            disabled={isUploading || isLoading || !storageReady}
            className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-bold text-white hover:bg-blue-700 disabled:cursor-wait disabled:opacity-60"
          >
            {isUploading
              ? <LoaderCircle aria-hidden="true" className="h-4 w-4 animate-spin" />
              : <Upload aria-hidden="true" className="h-4 w-4" />}
            {isUploading ? "Encrypting and uploading..." : "Upload CV"}
          </button>
        </div>
      </form>

      <div>
        <h3 className="font-bold text-gray-900">Stored documents</h3>
        {isLoading ? (
          <p role="status" className="mt-3 flex items-center gap-2 text-sm text-gray-600">
            <LoaderCircle aria-hidden="true" className="h-4 w-4 animate-spin" />
            Loading private CVs...
          </p>
        ) : documents.length === 0 ? (
          <p className="mt-3 rounded-lg bg-gray-50 p-4 text-sm text-gray-600">
            No CVs stored yet. Uploads remain private and can be deleted here.
          </p>
        ) : (
          <ul className="mt-3 divide-y divide-gray-100 rounded-xl border border-gray-200">
            {documents.map((document) => (
              <li key={document.id} className="grid min-w-0 gap-4 p-4 xl:grid-cols-[minmax(0,1fr)_minmax(0,40rem)] xl:items-center">
                <div className="flex min-w-0 items-start gap-3">
                  <FileText aria-hidden="true" className="mt-0.5 h-5 w-5 shrink-0 text-blue-600" />
                  <div className="min-w-0">
                    <p className="break-words font-semibold text-gray-900">{document.name}</p>
                    <p className="break-words text-sm text-gray-600 [overflow-wrap:anywhere]">{document.original_filename}</p>
                    <p className="mt-1 text-xs text-gray-500">
                      {document.mime_type} · {formatBytes(document.size_bytes)} · {formatDate(document.created_at)}
                    </p>
                    <p className="text-xs text-gray-500">
                      Auto-deletes {formatDate(document.expires_at)}
                    </p>
                  </div>
                </div>
                <div className="flex min-w-0 flex-wrap gap-2 xl:justify-end">
                  <button
                    type="button"
                    disabled={creatingSuggestionsForId !== null || extractingDocumentId !== null || isSavingPreviewSkill || !storageReady}
                    onClick={() => createProfileSuggestions(document)}
                    className="inline-flex items-center gap-2 rounded-lg border border-purple-200 px-3 py-2 text-sm font-semibold text-purple-700 hover:bg-purple-50 disabled:cursor-wait disabled:opacity-60"
                  >
                    {creatingSuggestionsForId === document.id
                      ? <LoaderCircle aria-hidden="true" className="h-4 w-4 animate-spin" />
                      : <Sparkles aria-hidden="true" className="h-4 w-4" />}
                    {creatingSuggestionsForId === document.id ? "Extracting locally..." : "Create suggestions"}
                  </button>
                  <button
                    type="button"
                    disabled={creatingSuggestionsForId !== null || extractingDocumentId !== null || isSavingPreviewSkill || !storageReady}
                    onClick={() => extractDocumentText(document)}
                    className="inline-flex items-center gap-2 rounded-lg border border-blue-200 px-3 py-2 text-sm font-semibold text-blue-700 hover:bg-blue-50 disabled:cursor-wait disabled:opacity-60"
                  >
                    {extractingDocumentId === document.id
                      ? <LoaderCircle aria-hidden="true" className="h-4 w-4 animate-spin" />
                      : <Eye aria-hidden="true" className="h-4 w-4" />}
                    {extractingDocumentId === document.id ? "Extracting..." : "Preview text"}
                  </button>
                  <a
                    href={`/api/v1/admin/career-agent/cvs/${document.id}/download`}
                    className="inline-flex items-center gap-2 rounded-lg border border-gray-300 px-3 py-2 text-sm font-semibold text-gray-800 hover:bg-gray-50"
                  >
                    <Download aria-hidden="true" className="h-4 w-4" />
                    Download
                  </a>
                  <button
                    type="button"
                    disabled={creatingSuggestionsForId !== null || extractingDocumentId !== null || isSavingPreviewSkill}
                    onClick={() => deleteDocument(document)}
                    className="inline-flex items-center gap-2 rounded-lg border border-red-200 px-3 py-2 text-sm font-semibold text-red-700 hover:bg-red-50 disabled:cursor-wait disabled:opacity-60"
                  >
                    <Trash2 aria-hidden="true" className="h-4 w-4" />
                    Delete
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>

      {extraction && (
        <section aria-labelledby="career-agent-cv-preview-title" className="space-y-3 rounded-xl border border-blue-200 bg-blue-50/60 p-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h3 id="career-agent-cv-preview-title" className="font-bold text-gray-900">
                Unverified text preview: {extraction.document_name}
              </h3>
              <p className="mt-1 text-sm leading-6 text-gray-700">
                Review every claim yourself. This preview is temporary and is not saved. It will
                not automatically add profile data; use the form below to add a selected skill
                as unverified, or create local suggestions from recognized CV sections. Only
                profile entries you manually verify can affect matching.
                {extraction.page_count !== null
                  ? ` Extracted from ${Math.min(extraction.page_count, 10)} of ${extraction.page_count} PDF pages.`
                  : ""}
                {extraction.truncated ? " The preview was truncated to stay within safe limits." : ""}
              </p>
            </div>
            <button
              type="button"
              disabled={isSavingPreviewSkill}
              onClick={() => {
                setExtraction(null);
                setSkillDraft("");
              }}
              className="rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm font-semibold text-gray-700 hover:bg-gray-50"
            >
              Clear preview
            </button>
          </div>
          <pre className="max-h-96 overflow-auto whitespace-pre-wrap break-words rounded-lg border border-gray-200 bg-white p-4 text-sm leading-6 text-gray-800">
            {extraction.text}
          </pre>
          <form onSubmit={addPreviewSkill} className="grid gap-3 rounded-lg border border-gray-200 bg-white p-4 sm:grid-cols-[1fr_auto] sm:items-end">
            <label className="space-y-1.5">
              <span className="block text-sm font-semibold text-gray-800">Skill you manually confirmed in this CV</span>
              <input
                type="text"
                required
                maxLength={100}
                value={skillDraft}
                onChange={(event) => setSkillDraft(event.target.value)}
                placeholder="e.g. Laravel"
                className="w-full rounded-lg border border-gray-300 px-3 py-2.5 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-100"
              />
            </label>
            <button
              type="submit"
              disabled={isSavingPreviewSkill || extractingDocumentId !== null || !skillDraft.trim()}
              className="rounded-lg border border-gray-300 px-3 py-2.5 text-sm font-semibold hover:bg-gray-50 disabled:cursor-wait disabled:opacity-60"
            >
              {isSavingPreviewSkill ? "Adding..." : "Add as unverified"}
            </button>
          </form>
          <p className="text-xs leading-5 text-gray-600">
            Only the skill and a CV document ID are saved; the extracted text is not. Verify the new
            entry in Profile skills below before it can affect matching.
          </p>
        </section>
      )}
    </section>
  );
}
