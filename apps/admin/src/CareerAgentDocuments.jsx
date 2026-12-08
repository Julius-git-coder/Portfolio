import { useEffect, useRef, useState } from "react";
import { Download, FileText, LoaderCircle, Trash2, Upload } from "lucide-react";
import { adminApi } from "./api.js";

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
  const [isLoading, setIsLoading] = useState(true);
  const [isUploading, setIsUploading] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const fileInputRef = useRef(null);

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
          setError(requestError.message || "Could not load CV documents.");
        }
      })
      .finally(() => {
        if (active) setIsLoading(false);
      });

    return () => {
      active = false;
    };
  }, []);

  const uploadDocument = async (event) => {
    event.preventDefault();
    if (!file) {
      setError("Choose a PDF or DOCX file to upload.");
      return;
    }

    setIsUploading(true);
    setError("");
    setNotice("");
    const body = new FormData();
    body.set("name", name);
    body.set("file", file);

    try {
      await adminApi("/admin/career-agent/cvs", { method: "POST", body });
      setName("");
      setFile(null);
      if (fileInputRef.current) fileInputRef.current.value = "";
      try {
        await loadDocuments();
        setNotice("CV uploaded and encrypted for private storage.");
      } catch (refreshError) {
        setStorageReady(false);
        setError(`CV uploaded, but the document list could not be refreshed: ${refreshError.message}`);
      }
    } catch (requestError) {
      if (requestError.status === 503) setStorageReady(false);
      setError(requestError.message || "Could not upload this CV.");
    } finally {
      setIsUploading(false);
    }
  };

  const deleteDocument = async (document) => {
    if (!window.confirm(`Permanently delete "${document.name}"?`)) return;
    setError("");
    setNotice("");
    try {
      await adminApi(`/admin/career-agent/cvs/${document.id}`, { method: "DELETE" });
      try {
        await loadDocuments();
        setNotice("CV document deleted.");
      } catch (refreshError) {
        setStorageReady(false);
        setError(`CV deleted, but the document list could not be refreshed: ${refreshError.message}`);
      }
    } catch (requestError) {
      if (requestError.status === 503) setStorageReady(false);
      setError(requestError.message || "Could not delete this CV.");
    }
  };

  return (
    <section aria-labelledby="career-agent-cvs-title" className="space-y-5 rounded-2xl border border-gray-200 bg-white p-5 shadow-sm sm:p-7">
      <div>
        <h2 id="career-agent-cvs-title" className="text-xl font-bold">Private CV documents</h2>
        <p className="mt-1 text-sm leading-6 text-gray-600">
          Upload PDF or DOCX files up to 4 MB. Files are encrypted by the API before storage,
          are never publicly linked, and are not parsed or submitted to employers. CV files
          and records are permanently deleted after the configured retention period (30 days by default).
        </p>
      </div>

      {storageMode === "development_local" && (
        <p className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm leading-6 text-amber-950">
          This environment uses the encrypted local development disk. Production CV storage is
          disabled until a private object-storage disk is configured.
        </p>
      )}

      {error && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-800">{error}</p>}
      {notice && <p role="status" className="rounded-lg bg-emerald-50 p-3 text-sm text-emerald-800">{notice}</p>}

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
              <li key={document.id} className="flex flex-col justify-between gap-4 p-4 sm:flex-row sm:items-center">
                <div className="flex min-w-0 items-start gap-3">
                  <FileText aria-hidden="true" className="mt-0.5 h-5 w-5 shrink-0 text-blue-600" />
                  <div className="min-w-0">
                    <p className="break-words font-semibold text-gray-900">{document.name}</p>
                    <p className="break-all text-sm text-gray-600">{document.original_filename}</p>
                    <p className="mt-1 text-xs text-gray-500">
                      {document.mime_type} · {formatBytes(document.size_bytes)} · {formatDate(document.created_at)}
                    </p>
                    <p className="text-xs text-gray-500">
                      Auto-deletes {formatDate(document.expires_at)}
                    </p>
                  </div>
                </div>
                <div className="flex shrink-0 gap-2">
                  <a
                    href={`/api/v1/admin/career-agent/cvs/${document.id}/download`}
                    className="inline-flex items-center gap-2 rounded-lg border border-gray-300 px-3 py-2 text-sm font-semibold text-gray-800 hover:bg-gray-50"
                  >
                    <Download aria-hidden="true" className="h-4 w-4" />
                    Download
                  </a>
                  <button
                    type="button"
                    onClick={() => deleteDocument(document)}
                    className="inline-flex items-center gap-2 rounded-lg border border-red-200 px-3 py-2 text-sm font-semibold text-red-700 hover:bg-red-50"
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
    </section>
  );
}
