import { useCallback, useEffect, useState } from "react";
import { ExternalLink, LoaderCircle, RefreshCw, ShieldCheck } from "lucide-react";
import { adminApi } from "./api.js";

const emptyForm = {
  company_name: "",
  board_token: "",
  permission_notes: "",
};

export default function CareerAgentSources() {
  const [form, setForm] = useState(emptyForm);
  const [skillForm, setSkillForm] = useState({ skill: "", evidence_note: "" });
  const [factForm, setFactForm] = useState({
    fact_type: "employment",
    fact: "",
    evidence_note: "",
    cv_document_id: "",
  });
  const [sources, setSources] = useState([]);
  const [profileSkills, setProfileSkills] = useState([]);
  const [profileFacts, setProfileFacts] = useState([]);
  const [cvDocuments, setCvDocuments] = useState([]);
  const [jobs, setJobs] = useState([]);
  const [pagination, setPagination] = useState(null);
  const [selectedSource, setSelectedSource] = useState("");
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [syncingSource, setSyncingSource] = useState(null);
  const [savingSkill, setSavingSkill] = useState(false);
  const [savingFact, setSavingFact] = useState(false);
  const [updatingSkill, setUpdatingSkill] = useState(null);
  const [updatingFact, setUpdatingFact] = useState(null);
  const [evaluatingJob, setEvaluatingJob] = useState(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const refreshData = useCallback(async (page = 1, sourceId = selectedSource) => {
    const query = new URLSearchParams({ page: String(page) });
    if (sourceId) query.set("source_id", sourceId);

    const [sourceResponse, jobResponse, profileResponse, factResponse, cvResponse] = await Promise.all([
      adminApi("/admin/career-agent/sources"),
      adminApi(`/admin/career-agent/jobs?${query}`),
      adminApi("/admin/career-agent/profile/skills"),
      adminApi("/admin/career-agent/profile/facts"),
      adminApi("/admin/career-agent/cvs"),
    ]);
    setSources(sourceResponse.sources);
    setProfileSkills(profileResponse.skills);
    setProfileFacts(factResponse.facts);
    setCvDocuments(cvResponse.documents);
    setJobs(jobResponse.data);
    setPagination({
      currentPage: jobResponse.current_page,
      lastPage: jobResponse.last_page,
      total: jobResponse.total,
    });
  }, [selectedSource]);

  useEffect(() => {
    let active = true;

    Promise.all([
      adminApi("/admin/career-agent/sources"),
      adminApi("/admin/career-agent/jobs"),
      adminApi("/admin/career-agent/profile/skills"),
      adminApi("/admin/career-agent/profile/facts"),
      adminApi("/admin/career-agent/cvs"),
    ])
      .then(([sourceResponse, jobResponse, profileResponse, factResponse, cvResponse]) => {
        if (!active) return;
        setSources(sourceResponse.sources);
        setProfileSkills(profileResponse.skills);
        setProfileFacts(factResponse.facts);
        setCvDocuments(cvResponse.documents);
        setJobs(jobResponse.data);
        setPagination({
          currentPage: jobResponse.current_page,
          lastPage: jobResponse.last_page,
          total: jobResponse.total,
        });
      })
      .catch((requestError) => {
        if (active) setError(requestError.message || "Could not load Greenhouse sources.");
      })
      .finally(() => {
        if (active) setIsLoading(false);
      });

    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    let active = true;
    const refreshProfileSkills = () => {
      adminApi("/admin/career-agent/profile/skills")
        .then((response) => {
          if (active) setProfileSkills(response.skills);
        })
        .catch((requestError) => {
          if (active) setError(requestError.message || "Could not refresh profile skills.");
        });
    };

    window.addEventListener("career-agent:profile-skills-updated", refreshProfileSkills);
    return () => {
      active = false;
      window.removeEventListener("career-agent:profile-skills-updated", refreshProfileSkills);
    };
  }, []);

  const addSource = async (event) => {
    event.preventDefault();
    setIsSaving(true);
    setError("");
    setNotice("");

    try {
      await adminApi("/admin/career-agent/sources", {
        method: "POST",
        body: form,
      });
      setForm(emptyForm);
      setSelectedSource("");
      await refreshData(1, "");
      setNotice("Greenhouse board added. Sync it to discover current public listings.");
    } catch (requestError) {
      setError(requestError.message || "Could not add the Greenhouse board.");
    } finally {
      setIsSaving(false);
    }
  };

  const syncSource = async (source) => {
    setSyncingSource(source.id);
    setError("");
    setNotice("");

    try {
      const response = await adminApi(`/admin/career-agent/sources/${source.id}/sync`, {
        method: "POST",
      });
      setSelectedSource(String(source.id));
      await refreshData(1, String(source.id));
      setNotice(
        `Sync complete: ${response.result.synced} listing(s) stored; ` +
        `${response.result.skipped} invalid listing(s) skipped. Discovery only—no applications were submitted.`,
      );
    } catch (requestError) {
      let message = requestError.message || "Greenhouse synchronization failed.";
      try {
        await refreshData();
      } catch (refreshError) {
        message += ` Source status could not be refreshed: ${refreshError.message || "unknown error"}`;
      }
      setError(message);
    } finally {
      setSyncingSource(null);
    }
  };

  const toggleSource = async (source) => {
    setError("");
    setNotice("");
    try {
      await adminApi(`/admin/career-agent/sources/${source.id}`, {
        method: "PATCH",
        body: {
          is_enabled: !source.is_enabled,
          permission_notes: source.permission_notes || "",
        },
      });
      await refreshData();
      setNotice(`${source.company_name} source ${source.is_enabled ? "disabled" : "enabled"}.`);
    } catch (requestError) {
      setError(requestError.message || "Could not update the source.");
    }
  };

  const changePage = async (page) => {
    setError("");
    try {
      await refreshData(page);
    } catch (requestError) {
      setError(requestError.message || "Could not load that page of job listings.");
    }
  };

  const addSkill = async (event) => {
    event.preventDefault();
    setSavingSkill(true);
    setError("");
    setNotice("");

    try {
      await adminApi("/admin/career-agent/profile/skills", {
        method: "POST",
        body: skillForm,
      });
      setSkillForm({ skill: "", evidence_note: "" });
      const response = await adminApi("/admin/career-agent/profile/skills");
      setProfileSkills(response.skills);
      setNotice("Skill added as unverified. Verify it against your CV before it affects match scores.");
    } catch (requestError) {
      setError(requestError.message || "Could not add that profile skill.");
    } finally {
      setSavingSkill(false);
    }
  };

  const updateSkillVerification = async (skill) => {
    const verifying = !skill.is_verified;
    if (verifying && !window.confirm(
      `Confirm you checked "${skill.skill}" against the cited evidence and that it accurately describes your experience?`,
    )) {
      return;
    }

    setUpdatingSkill(skill.id);
    setError("");
    setNotice("");
    try {
      const response = await adminApi(`/admin/career-agent/profile/skills/${skill.id}`, {
        method: "PATCH",
        body: {
          is_verified: verifying,
          evidence_note: skill.evidence_note,
        },
      });
      setProfileSkills((current) => current.map((item) => (
        item.id === skill.id ? response.skill : item
      )));
      setNotice(verifying
        ? `${skill.skill} is verified and can now be used in dry-run matching.`
        : `${skill.skill} is unverified and excluded from matching.`);
    } catch (requestError) {
      setError(requestError.message || "Could not update skill verification.");
    } finally {
      setUpdatingSkill(null);
    }
  };

  const removeSkill = async (skill) => {
    if (!window.confirm(`Remove "${skill.skill}" from the verified profile?`)) return;
    setUpdatingSkill(skill.id);
    setError("");
    setNotice("");
    try {
      await adminApi(`/admin/career-agent/profile/skills/${skill.id}`, { method: "DELETE" });
      setProfileSkills((current) => current.filter((item) => item.id !== skill.id));
      setNotice(`${skill.skill} removed from the profile.`);
    } catch (requestError) {
      setError(requestError.message || "Could not remove that profile skill.");
    } finally {
      setUpdatingSkill(null);
    }
  };

  const addFact = async (event) => {
    event.preventDefault();
    setSavingFact(true);
    setError("");
    setNotice("");

    try {
      const body = {
        fact_type: factForm.fact_type,
        fact: factForm.fact,
        evidence_note: factForm.evidence_note,
      };
      if (factForm.cv_document_id) {
        body.cv_document_id = Number(factForm.cv_document_id);
      }
      const response = await adminApi("/admin/career-agent/profile/facts", {
        method: "POST",
        body,
      });
      setProfileFacts((current) => [response.fact, ...current]);
      setFactForm({
        fact_type: "employment",
        fact: "",
        evidence_note: "",
        cv_document_id: "",
      });
      setNotice("Professional fact added as unverified. Verify it against the cited evidence.");
    } catch (requestError) {
      setError(requestError.message || "Could not add that professional fact.");
    } finally {
      setSavingFact(false);
    }
  };

  const updateFactVerification = async (fact) => {
    const verifying = !fact.is_verified;
    if (verifying && !window.confirm(
      `Confirm you checked "${fact.fact}" against the cited evidence and that it accurately describes your experience?`,
    )) {
      return;
    }

    setUpdatingFact(fact.id);
    setError("");
    setNotice("");
    try {
      const response = await adminApi(`/admin/career-agent/profile/facts/${fact.id}`, {
        method: "PATCH",
        body: {
          is_verified: verifying,
          evidence_note: fact.evidence_note,
        },
      });
      setProfileFacts((current) => current.map((item) => (
        item.id === fact.id ? response.fact : item
      )));
      setNotice(verifying
        ? "Professional fact verified and available for supported matching."
        : "Professional fact unverified and excluded from matching.");
    } catch (requestError) {
      setError(requestError.message || "Could not update professional fact verification.");
    } finally {
      setUpdatingFact(null);
    }
  };

  const removeFact = async (fact) => {
    if (!window.confirm("Remove this professional fact from the profile?")) return;
    setUpdatingFact(fact.id);
    setError("");
    setNotice("");
    try {
      await adminApi(`/admin/career-agent/profile/facts/${fact.id}`, { method: "DELETE" });
      setProfileFacts((current) => current.filter((item) => item.id !== fact.id));
      setNotice("Professional fact removed from the profile.");
    } catch (requestError) {
      setError(requestError.message || "Could not remove that professional fact.");
    } finally {
      setUpdatingFact(null);
    }
  };

  const evaluateJob = async (job) => {
    setEvaluatingJob(job.id);
    setError("");
    setNotice("");
    try {
      const response = await adminApi(`/admin/career-agent/jobs/${job.id}/evaluate`, {
        method: "POST",
      });
      setJobs((current) => current.map((item) => (
        item.id === job.id ? { ...item, evaluation: response.evaluation } : item
      )));
      setNotice(
        `Dry-run match evaluation complete for ${job.title}. No application was prepared or submitted.`,
      );
    } catch (requestError) {
      setError(requestError.message || "Could not evaluate this listing.");
    } finally {
      setEvaluatingJob(null);
    }
  };

  return (
    <section className="space-y-5 rounded-2xl border border-gray-200 bg-white p-5 shadow-sm sm:p-7">
      <div>
        <h2 className="text-xl font-bold">Official job sources</h2>
        <p className="mt-1 max-w-3xl text-sm leading-6 text-gray-600">
          Add a Greenhouse board token from an official company careers page, then sync its public
          listings. The public Job Board endpoint returns one complete response rather than pages;
          listing pagination is available in this dashboard.
        </p>
      </div>

      <div className="flex items-start gap-3 rounded-xl border border-blue-200 bg-blue-50 p-4 text-sm text-blue-950">
        <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0" />
        <p>
          Discovery only. A public listing feed does not grant application-submission permission.
          No submission connector is connected, and syncing never submits applications.
        </p>
      </div>

      <div className="space-y-4 rounded-xl border border-gray-200 p-4">
        <div>
          <h3 className="font-bold">Profile skills and verification</h3>
          <p className="mt-1 text-sm leading-6 text-gray-600">
            Add skills exactly as supported by your CV or portfolio and cite where you verified
            each one. New skills are excluded from matching until you explicitly verify them.
            Do not enter contact details, legal declarations, or other sensitive information here.
          </p>
        </div>
        <form onSubmit={addSkill} className="grid gap-3 sm:grid-cols-2">
          <label className="space-y-1.5">
            <span className="block text-sm font-semibold">Skill or technology</span>
            <input
              required
              maxLength={100}
              value={skillForm.skill}
              onChange={(event) => setSkillForm((current) => ({ ...current, skill: event.target.value }))}
              placeholder="e.g. Laravel"
              className="w-full rounded-lg border border-gray-300 px-3 py-2.5 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-100"
            />
          </label>
          <label className="space-y-1.5">
            <span className="block text-sm font-semibold">Evidence reference</span>
            <input
              required
              maxLength={500}
              value={skillForm.evidence_note}
              onChange={(event) => setSkillForm((current) => ({ ...current, evidence_note: event.target.value }))}
              placeholder="e.g. CV, Skills section"
              className="w-full rounded-lg border border-gray-300 px-3 py-2.5 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-100"
            />
          </label>
          <div className="sm:col-span-2">
            <button
              type="submit"
              disabled={savingSkill}
              className="rounded-lg border border-gray-300 px-3 py-2 text-sm font-semibold hover:bg-gray-50 disabled:opacity-50"
            >
              {savingSkill ? "Adding skill..." : "Add unverified skill"}
            </button>
          </div>
        </form>
        {isLoading ? (
          <p role="status" className="text-sm text-gray-600">Loading profile skills...</p>
        ) : profileSkills.length === 0 ? (
          <p className="rounded-lg bg-gray-50 p-4 text-sm text-gray-600">
            No profile skills added. Matching requires skills you have manually verified.
          </p>
        ) : (
          <ul className="space-y-2">
            {profileSkills.map((skill) => (
              <li key={skill.id} className="flex flex-col gap-3 rounded-lg bg-gray-50 p-3 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <p className="font-semibold">
                    {skill.skill}
                    <span className={`ml-2 rounded-full px-2 py-0.5 text-xs font-semibold ${
                      skill.is_verified ? "bg-emerald-100 text-emerald-800" : "bg-amber-100 text-amber-900"
                    }`}>
                      {skill.is_verified ? "Verified" : "Unverified"}
                    </span>
                  </p>
                  <p className="mt-1 text-xs text-gray-600">Evidence: {skill.evidence_note}</p>
                </div>
                <div className="flex shrink-0 gap-2">
                  <button
                    type="button"
                    disabled={updatingSkill !== null}
                    onClick={() => updateSkillVerification(skill)}
                    className="rounded-lg border border-gray-300 px-3 py-2 text-sm font-semibold hover:bg-white disabled:opacity-50"
                  >
                    {skill.is_verified ? "Unverify" : "Verify"}
                  </button>
                  <button
                    type="button"
                    disabled={updatingSkill !== null}
                    onClick={() => removeSkill(skill)}
                    className="rounded-lg border border-red-200 px-3 py-2 text-sm font-semibold text-red-700 hover:bg-red-50 disabled:opacity-50"
                  >
                    Remove
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="space-y-4 rounded-xl border border-gray-200 p-4">
        <div>
          <h3 className="font-bold">Professional facts and verification</h3>
          <p className="mt-1 text-sm leading-6 text-gray-600">
            Add employment, education, certification, project, or achievement facts manually.
            Facts remain unverified until you review them against the cited evidence. They are
            encrypted at rest and are never inferred from CV text automatically.
          </p>
        </div>
        <form onSubmit={addFact} className="grid gap-3 sm:grid-cols-2">
          <label className="space-y-1.5">
            <span className="block text-sm font-semibold">Fact type</span>
            <select
              required
              value={factForm.fact_type}
              onChange={(event) => setFactForm((current) => ({ ...current, fact_type: event.target.value }))}
              className="w-full rounded-lg border border-gray-300 px-3 py-2.5"
            >
              <option value="employment">Employment</option>
              <option value="education">Education</option>
              <option value="certification">Certification</option>
              <option value="project">Project</option>
              <option value="achievement">Achievement</option>
            </select>
          </label>
          <label className="space-y-1.5">
            <span className="block text-sm font-semibold">CV source (optional)</span>
            <select
              value={factForm.cv_document_id}
              onChange={(event) => setFactForm((current) => ({ ...current, cv_document_id: event.target.value }))}
              className="w-full rounded-lg border border-gray-300 px-3 py-2.5"
            >
              <option value="">No CV source</option>
              {cvDocuments.map((document) => (
                <option key={document.id} value={document.id}>{document.name}</option>
              ))}
            </select>
          </label>
          <label className="space-y-1.5 sm:col-span-2">
            <span className="block text-sm font-semibold">Professional fact</span>
            <textarea
              required
              rows={3}
              maxLength={2000}
              value={factForm.fact}
              onChange={(event) => setFactForm((current) => ({ ...current, fact: event.target.value }))}
              placeholder="e.g. Built an internal scheduling platform using Laravel."
              className="w-full rounded-lg border border-gray-300 px-3 py-2.5"
            />
          </label>
          <label className="space-y-1.5 sm:col-span-2">
            <span className="block text-sm font-semibold">Evidence reference</span>
            <input
              required
              maxLength={500}
              value={factForm.evidence_note}
              onChange={(event) => setFactForm((current) => ({ ...current, evidence_note: event.target.value }))}
              placeholder="e.g. CV, Project Experience section"
              className="w-full rounded-lg border border-gray-300 px-3 py-2.5"
            />
          </label>
          <div className="sm:col-span-2">
            <button
              type="submit"
              disabled={savingFact}
              className="rounded-lg border border-gray-300 px-3 py-2 text-sm font-semibold hover:bg-gray-50 disabled:opacity-50"
            >
              {savingFact ? "Adding fact..." : "Add unverified fact"}
            </button>
          </div>
        </form>
        {isLoading ? (
          <p role="status" className="text-sm text-gray-600">Loading professional facts...</p>
        ) : profileFacts.length === 0 ? (
          <p className="rounded-lg bg-gray-50 p-4 text-sm text-gray-600">
            No professional facts added.
          </p>
        ) : (
          <ul className="space-y-2">
            {profileFacts.map((fact) => (
              <li key={fact.id} className="flex flex-col gap-3 rounded-lg bg-gray-50 p-3 sm:flex-row sm:items-start sm:justify-between">
                <div className="min-w-0">
                  <p className="font-semibold">
                    {fact.fact}
                    <span className={`ml-2 rounded-full px-2 py-0.5 text-xs font-semibold ${
                      fact.is_verified ? "bg-emerald-100 text-emerald-800" : "bg-amber-100 text-amber-900"
                    }`}>
                      {fact.is_verified ? "Verified" : "Unverified"}
                    </span>
                  </p>
                  <p className="mt-1 text-xs capitalize text-gray-600">{fact.fact_type}</p>
                  <p className="mt-1 text-xs text-gray-600">Evidence: {fact.evidence_note}</p>
                </div>
                <div className="flex shrink-0 gap-2">
                  <button
                    type="button"
                    disabled={updatingFact !== null}
                    onClick={() => updateFactVerification(fact)}
                    className="rounded-lg border border-gray-300 px-3 py-2 text-sm font-semibold hover:bg-white disabled:opacity-50"
                  >
                    {fact.is_verified ? "Unverify" : "Verify"}
                  </button>
                  <button
                    type="button"
                    disabled={updatingFact !== null}
                    onClick={() => removeFact(fact)}
                    className="rounded-lg border border-red-200 px-3 py-2 text-sm font-semibold text-red-700 hover:bg-red-50 disabled:opacity-50"
                  >
                    Remove
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>

      {error && (
        <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">
          {error}
        </div>
      )}
      {notice && (
        <div role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-800">
          {notice}
        </div>
      )}

      <form onSubmit={addSource} className="grid gap-3 rounded-xl bg-gray-50 p-4 md:grid-cols-2">
        <label className="space-y-1.5">
          <span className="block text-sm font-semibold">Company name</span>
          <input
            required
            maxLength={160}
            value={form.company_name}
            onChange={(event) => setForm((current) => ({ ...current, company_name: event.target.value }))}
            className="w-full rounded-lg border border-gray-300 bg-white px-3 py-2.5 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-100"
          />
        </label>
        <label className="space-y-1.5">
          <span className="block text-sm font-semibold">Greenhouse board token</span>
          <input
            required
            maxLength={120}
            pattern="[A-Za-z0-9_-]+"
            value={form.board_token}
            onChange={(event) => setForm((current) => ({ ...current, board_token: event.target.value }))}
            placeholder="company-name"
            className="w-full rounded-lg border border-gray-300 bg-white px-3 py-2.5 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-100"
          />
          <span className="block text-xs text-gray-500">
            Token only—not a URL. See the official board address at boards.greenhouse.io/[token].
          </span>
        </label>
        <label className="space-y-1.5 md:col-span-2">
          <span className="block text-sm font-semibold">Terms / permission notes (optional)</span>
          <textarea
            rows={2}
            maxLength={2000}
            value={form.permission_notes}
            onChange={(event) => setForm((current) => ({ ...current, permission_notes: event.target.value }))}
            className="w-full rounded-lg border border-gray-300 bg-white px-3 py-2.5 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-100"
          />
        </label>
        <div className="md:col-span-2">
          <button
            type="submit"
            disabled={isSaving}
            className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-bold text-white hover:bg-blue-700 disabled:opacity-60"
          >
            {isSaving && <LoaderCircle className="h-4 w-4 animate-spin" />}
            {isSaving ? "Adding source..." : "Add Greenhouse board"}
          </button>
        </div>
      </form>

      {isLoading ? (
        <div role="status" className="flex items-center gap-2 text-sm text-gray-600">
          <LoaderCircle className="h-4 w-4 animate-spin" />
          Loading sources and job listings...
        </div>
      ) : (
        <>
          <div className="space-y-3">
            <h3 className="font-bold">Configured boards</h3>
            {sources.length === 0 ? (
              <p className="rounded-xl border border-dashed border-gray-300 p-5 text-sm text-gray-600">
                No Greenhouse boards added yet.
              </p>
            ) : sources.map((source) => (
              <div key={source.id} className="flex flex-col gap-3 rounded-xl border border-gray-200 p-4 sm:flex-row sm:items-center sm:justify-between">
                <div className="min-w-0">
                  <p className="font-semibold">{source.company_name}</p>
                  <p className="mt-1 text-xs text-gray-600">
                    Greenhouse · {source.jobs_count} listing(s) · {source.health_status}
                    {source.last_synced_at
                      ? ` · Last sync ${new Date(source.last_synced_at).toLocaleString()}`
                      : " · Never synced"}
                  </p>
                </div>
                <div className="flex shrink-0 gap-2">
                  <button
                    type="button"
                    disabled={syncingSource !== null || !source.is_enabled}
                    onClick={() => syncSource(source)}
                    className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-3 py-2 text-sm font-semibold text-white hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    {syncingSource === source.id
                      ? <LoaderCircle className="h-4 w-4 animate-spin" />
                      : <RefreshCw className="h-4 w-4" />}
                    Sync jobs
                  </button>
                  <button
                    type="button"
                    disabled={syncingSource !== null}
                    onClick={() => toggleSource(source)}
                    className="rounded-lg border border-gray-300 px-3 py-2 text-sm font-semibold hover:bg-gray-50 disabled:opacity-50"
                  >
                    {source.is_enabled ? "Disable" : "Enable"}
                  </button>
                </div>
              </div>
            ))}
          </div>

          <div className="space-y-3 border-t border-gray-100 pt-5">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h3 className="font-bold">Discovered listings</h3>
                <p className="text-xs text-gray-500">{pagination?.total || 0} stored listing(s)</p>
              </div>
              <label className="text-sm font-medium">
                Filter by source
                <select
                  value={selectedSource}
                  onChange={async (event) => {
                    const sourceId = event.target.value;
                    setSelectedSource(sourceId);
                    try {
                      await refreshData(1, sourceId);
                    } catch (requestError) {
                      setError(requestError.message || "Could not filter listings.");
                    }
                  }}
                  className="ml-2 rounded-lg border border-gray-300 bg-white px-3 py-2"
                >
                  <option value="">All sources</option>
                  {sources.map((source) => (
                    <option key={source.id} value={source.id}>{source.company_name}</option>
                  ))}
                </select>
              </label>
            </div>
            {jobs.length === 0 ? (
              <p className="rounded-xl border border-dashed border-gray-300 p-5 text-sm text-gray-600">
                No listings found. Add a board and run a sync.
              </p>
            ) : (
              <div className="space-y-3">
                {jobs.map((job) => (
                  <article key={job.id} className="rounded-xl border border-gray-200 p-4">
                    <div className="flex flex-col justify-between gap-2 sm:flex-row">
                      <div>
                        <p className="font-semibold">{job.title}</p>
                        <p className="mt-1 text-sm text-gray-600">
                          {job.company_name}{job.location ? ` · ${job.location}` : ""}
                        </p>
                      </div>
                      <a
                        href={job.absolute_url}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex shrink-0 items-center gap-1 text-sm font-semibold text-blue-700 hover:text-blue-900"
                      >
                        View job listing <ExternalLink className="h-4 w-4" />
                      </a>
                    </div>
                    {job.content_text && (
                      <p className="mt-3 whitespace-pre-line text-sm leading-6 text-gray-700">
                        {job.content_text.length > 360
                          ? `${job.content_text.slice(0, 360).trimEnd()}…`
                          : job.content_text}
                      </p>
                    )}
                    <div className="mt-4 border-t border-gray-100 pt-3">
                      <button
                        type="button"
                        disabled={evaluatingJob !== null}
                        onClick={() => evaluateJob(job)}
                        className="rounded-lg border border-blue-200 px-3 py-2 text-sm font-semibold text-blue-800 hover:bg-blue-50 disabled:opacity-50"
                      >
                        {evaluatingJob === job.id ? "Evaluating..." : job.evaluation ? "Re-evaluate (dry run)" : "Evaluate match (dry run)"}
                      </button>
                      {job.evaluation && (
                        <div className="mt-3 rounded-lg bg-gray-50 p-3 text-sm">
                          {job.evaluation.is_stale && (
                            <p role="status" className="mb-2 rounded-lg bg-amber-100 px-3 py-2 text-xs font-semibold text-amber-950">
                              This evaluation is out of date because the job, verified skills, or match policy changed. Re-evaluate before relying on it.
                            </p>
                          )}
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-bold">
                              {job.evaluation.is_stale ? "Previous match score" : "Match score"}: {job.evaluation.score === null ? "Unavailable" : `${job.evaluation.score}/100`}
                            </span>
                            <span className="rounded-full bg-amber-100 px-2 py-0.5 text-xs font-semibold text-amber-900">
                              Dry run only
                            </span>
                            <span className="text-xs text-gray-600">
                              {job.evaluation.outcome.replaceAll("_", " ")} · threshold {job.evaluation.minimum_match_score}/100 · {job.evaluation.verified_skill_count} verified skill(s) · policy v{job.evaluation.policy_version}
                            </span>
                          </div>
                          {job.evaluation.matched_evidence.length > 0 && (
                            <p className="mt-2 text-gray-700">
                              Matched: {job.evaluation.matched_evidence
                                .map((item) => `${item.skill} (${item.found_in.join(", ")})`)
                                .join("; ")}
                            </p>
                          )}
                          {job.evaluation.missing_skills.length > 0 && (
                            <p className="mt-1 text-gray-700">
                              Not found in listing: {job.evaluation.missing_skills.join(", ")}
                            </p>
                          )}
                          {job.evaluation.missing_skills.length === 0
                            && job.evaluation.outcome !== "profile_incomplete"
                            && <p className="mt-1 text-gray-700">All verified profile skills were found in the listing.</p>}
                          <p className="mt-2 text-xs leading-5 text-gray-600">
                            Equal-weight exact phrase matching is a triage signal, not a qualification
                            or eligibility decision. This does not select a CV, prepare answers, or submit.
                          </p>
                        </div>
                      )}
                    </div>
                  </article>
                ))}
              </div>
            )}
            {pagination && pagination.lastPage > 1 && (
              <div className="flex items-center justify-between pt-2">
                <button
                  type="button"
                  disabled={pagination.currentPage <= 1}
                  onClick={() => changePage(pagination.currentPage - 1)}
                  className="rounded-lg border border-gray-300 px-3 py-2 text-sm font-semibold disabled:opacity-50"
                >
                  Previous
                </button>
                <span className="text-sm text-gray-600">
                  Page {pagination.currentPage} of {pagination.lastPage}
                </span>
                <button
                  type="button"
                  disabled={pagination.currentPage >= pagination.lastPage}
                  onClick={() => changePage(pagination.currentPage + 1)}
                  className="rounded-lg border border-gray-300 px-3 py-2 text-sm font-semibold disabled:opacity-50"
                >
                  Next
                </button>
              </div>
            )}
          </div>
        </>
      )}
    </section>
  );
}
