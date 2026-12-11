import { useCallback, useEffect, useRef, useState } from "react";
import { ExternalLink, LoaderCircle, RefreshCw, ShieldCheck, Sparkles } from "lucide-react";
import { adminApi } from "./api.js";
import { useConfirm, useToast } from "./ToastProvider.jsx";

const emptyForm = {
  company_name: "",
  board_token: "",
  permission_notes: "",
};

function formatProfileEvidence(factIds, skillIds, profileFacts, profileSkills) {
  const evidence = [
    ...factIds.map((id) => {
      const fact = profileFacts.find((item) => item.id === id);
      return fact ? `Fact: ${fact.fact}` : `Fact #${id} unavailable`;
    }),
    ...skillIds.map((id) => {
      const skill = profileSkills.find((item) => item.id === id);
      return skill ? `Skill: ${skill.skill}` : `Skill #${id} unavailable`;
    }),
  ];

  return evidence.length > 0 ? evidence.join("; ") : "No verified profile evidence supports this requirement.";
}

async function loadPublicPortfolioSection(section, getDefaultPortfolioItems) {
  const response = await fetch(`/api/v1/portfolio-content/${encodeURIComponent(section)}`, {
    headers: { Accept: "application/json" },
    cache: "no-store",
  });
  const payload = await response.json();
  if (!response.ok) {
    throw new Error(payload.message || `Could not load public ${section} portfolio content.`);
  }

  const merged = new Map(getDefaultPortfolioItems(section).map((item) => [
    item.slug,
    { ...item.content, slug: item.slug, sort_order: item.sort_order },
  ]));
  (payload.hidden_slugs || []).forEach((slug) => merged.delete(slug));
  (payload.items || []).forEach((item) => {
    merged.set(item.slug, {
      ...merged.get(item.slug),
      ...item.content,
      slug: item.slug,
      sort_order: item.sort_order,
    });
  });

  return [...merged.values()].sort((first, second) => first.sort_order - second.sort_order);
}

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
  const [importingPortfolio, setImportingPortfolio] = useState(false);
  const [updatingSkill, setUpdatingSkill] = useState(null);
  const [updatingFact, setUpdatingFact] = useState(null);
  const [evaluatingJob, setEvaluatingJob] = useState(null);
  const [preparingJob, setPreparingJob] = useState(null);
  const [reviewingRun, setReviewingRun] = useState(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [verificationPending, setVerificationPending] = useState(null);
  const [verificationAcknowledged, setVerificationAcknowledged] = useState(false);
  const verificationDialogRef = useRef(null);
  const confirm = useConfirm();
  const { notify } = useToast();

  useEffect(() => {
    if (error) notify(error, { type: "error" });
  }, [error, notify]);

  useEffect(() => {
    if (notice) notify(notice);
  }, [notice, notify]);

  useEffect(() => {
    const dialog = verificationDialogRef.current;
    if (!verificationPending || !dialog || dialog.open) return undefined;

    dialog.showModal();
    return () => {
      if (dialog.open) dialog.close();
    };
  }, [verificationPending]);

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
    const refreshProfile = () => {
      Promise.all([
        adminApi("/admin/career-agent/profile/skills"),
        adminApi("/admin/career-agent/profile/facts"),
        adminApi("/admin/career-agent/cvs"),
      ])
        .then(([skillResponse, factResponse, cvResponse]) => {
          if (!active) return;
          setProfileSkills(skillResponse.skills);
          setProfileFacts(factResponse.facts);
          setCvDocuments(cvResponse.documents);
        })
        .catch((requestError) => {
          if (active) setError(requestError.message || "Could not refresh profile onboarding data.");
        });
    };

    const events = [
      "career-agent:profile-skills-updated",
      "career-agent:profile-facts-updated",
      "career-agent:cvs-updated",
    ];
    events.forEach((eventName) => window.addEventListener(eventName, refreshProfile));
    return () => {
      active = false;
      events.forEach((eventName) => window.removeEventListener(eventName, refreshProfile));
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
      setNotice("Skill added as unverified. Verify it against your CV before it affects keyword coverage or AI requirement analysis.");
    } catch (requestError) {
      setError(requestError.message || "Could not add that profile skill.");
    } finally {
      setSavingSkill(false);
    }
  };

  const updateSkillVerification = async (skill) => {
    const verifying = !skill.is_verified;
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
    if (!await confirm({
      title: "Remove this profile skill?",
      description: `"${skill.skill}" will be removed from the profile and excluded from future matching.`,
      confirmLabel: "Remove skill",
      variant: "danger",
    })) return;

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

  const requestProfileVerification = (kind, item) => {
    if (item.is_verified) {
      if (kind === "skill") updateSkillVerification(item);
      else updateFactVerification(item);
      return;
    }

    setVerificationAcknowledged(false);
    setVerificationPending({ kind, item });
  };

  const confirmProfileVerification = () => {
    if (!verificationPending || !verificationAcknowledged) return;

    const { kind, item } = verificationPending;
    setVerificationPending(null);
    setVerificationAcknowledged(false);
    if (kind === "skill") updateSkillVerification(item);
    else updateFactVerification(item);
  };

  const removeFact = async (fact) => {
    if (!await confirm({
      title: "Remove this professional fact?",
      description: "This fact will be removed from the verified profile and excluded from future matching.",
      confirmLabel: "Remove fact",
      variant: "danger",
    })) return;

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

  const importPublicPortfolio = async () => {
    setImportingPortfolio(true);
    setError("");
    setNotice("");
    try {
      const { getDefaultPortfolioItems } = await import("./portfolioContentDefaults.js");
      const [experienceItems, projectItems, skillItems] = await Promise.all([
        loadPublicPortfolioSection("experience", getDefaultPortfolioItems),
        loadPublicPortfolioSection("projects", getDefaultPortfolioItems),
        loadPublicPortfolioSection("skills", getDefaultPortfolioItems),
      ]);
      const payload = {
        experience: experienceItems.map((item) => ({
          slug: item.slug,
          fact: [
            [item.title, item.company].filter(Boolean).join(" at "),
            item.year ? `(${item.year})` : "",
            item.description,
          ].filter(Boolean).join(". "),
        })).filter((item) => item.fact.trim() !== ""),
        projects: projectItems.map((item) => ({
          slug: item.slug,
          fact: [
            item.title,
            item.description,
            Array.isArray(item.tech) && item.tech.length > 0
              ? `Technologies: ${item.tech.join(", ")}`
              : "",
          ].filter(Boolean).join(". "),
        })).filter((item) => item.fact.trim() !== ""),
        skills: skillItems.filter((item) => item.name).map((item) => ({
          slug: item.slug,
          skill: item.name,
        })),
      };
      const result = await adminApi("/admin/career-agent/profile/import-portfolio", {
        method: "POST",
        body: payload,
      });
      const [skillResponse, factResponse] = await Promise.all([
        adminApi("/admin/career-agent/profile/skills"),
        adminApi("/admin/career-agent/profile/facts"),
      ]);
      setProfileSkills(skillResponse.skills);
      setProfileFacts(factResponse.facts);

      setNotice(
        `Imported ${result.facts_added} fact and ${result.skills_added} skill suggestion(s) from public portfolio content; ` +
        `${result.duplicates_skipped} duplicate(s) skipped. Review every suggestion before verifying it.`,
      );
    } catch (requestError) {
      setError(requestError.message || "Could not import public portfolio content.");
    } finally {
      setImportingPortfolio(false);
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
        `Profile keyword coverage refreshed for ${job.title}. Use the evidence-backed analysis for a job-fit estimate.`,
      );
    } catch (requestError) {
      setError(requestError.message || "Could not evaluate this listing.");
    } finally {
      setEvaluatingJob(null);
    }
  };

  const updateJobPreparation = (jobId, run) => {
    setJobs((current) => current.map((item) => (
      item.id === jobId ? { ...item, latest_preparation: run } : item
    )));
  };

  const refreshPreparation = async (job, run) => {
    setError("");
    try {
      const response = await adminApi(`/admin/career-agent/preparation-runs/${run.id}`);
      updateJobPreparation(job.id, response.run);
    } catch (requestError) {
      setError(requestError.message || "Could not refresh AI preparation status.");
    }
  };

  const generatePreparation = async (job) => {
    const accepted = await confirm({
      title: "Analyze this job and prepare a draft?",
      description: "The public job listing and only your manually verified profile facts and skills will be sent to Groq. Common email, phone, street-address, and URL patterns are redacted first. Raw CV files/text and unverified profile data are excluded. Nothing will be submitted.",
      confirmLabel: "Analyze & draft",
      variant: "primary",
    });
    if (!accepted) return;

    setPreparingJob(job.id);
    setError("");
    setNotice("");
    try {
      let run = (await adminApi(`/admin/career-agent/jobs/${job.id}/preparation-runs`, {
        method: "POST",
      })).run;
      updateJobPreparation(job.id, run);

      for (let attempt = 0; attempt < 30 && ["queued", "processing"].includes(run.status); attempt++) {
        await new Promise((resolve) => setTimeout(resolve, 1000));
        run = (await adminApi(`/admin/career-agent/preparation-runs/${run.id}`)).run;
        updateJobPreparation(job.id, run);
      }

      if (run.status === "completed") {
        setNotice("AI preparation is ready for admin review. No application was submitted.");
      } else if (run.status === "failed") {
        setError(run.error_message || "AI preparation failed.");
      } else {
        setNotice("AI preparation is still running. Refresh its status before reviewing.");
      }
    } catch (requestError) {
      setError(requestError.message || "Could not generate AI preparation.");
    } finally {
      setPreparingJob(null);
    }
  };

  const reviewPreparation = async (job, run, reviewStatus) => {
    setReviewingRun(run.id);
    setError("");
    setNotice("");
    try {
      const response = await adminApi(`/admin/career-agent/preparation-runs/${run.id}/review`, {
        method: "POST",
        body: { review_status: reviewStatus },
      });
      updateJobPreparation(job.id, response.run);
      setNotice(reviewStatus === "accepted"
        ? "Draft marked reviewed and accepted for use. No application was submitted."
        : "Draft rejected. No application was submitted.");
    } catch (requestError) {
      setError(requestError.message || "Could not record the preparation review.");
    } finally {
      setReviewingRun(null);
    }
  };

  return (
    <section className="space-y-5 rounded-2xl border border-gray-200 bg-white p-5 shadow-sm sm:p-7">
      <div>
        <h2 className="text-xl font-bold">Official job sources</h2>
        <p className="mt-1 max-w-3xl text-sm leading-6 text-gray-600">
          Add a Greenhouse board token from an official company careers page. Enabled boards sync
          daily at 06:00 when the Laravel scheduler is running; you can also sync one immediately.
          The public Job Board endpoint returns one complete response rather than pages, and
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
          <h3 className="font-bold">Profile onboarding</h3>
          <p className="mt-1 text-sm leading-6 text-gray-600">
            Import published UserView experience, projects, and skills as unverified suggestions. Use the
            private CV manager above to create CV suggestions with local section-heading rules; raw CV text
            is not persisted or sent to Groq.
          </p>
        </div>
        <button
          type="button"
          disabled={importingPortfolio}
          onClick={importPublicPortfolio}
          className="inline-flex items-center gap-2 rounded-lg border border-gray-300 px-3 py-2 text-sm font-semibold hover:bg-gray-50 disabled:opacity-50"
        >
          {importingPortfolio && <LoaderCircle className="h-4 w-4 animate-spin" />}
          {importingPortfolio ? "Importing portfolio..." : "Import public portfolio"}
        </button>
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
              <li key={skill.id} className="grid min-w-0 gap-3 rounded-lg bg-gray-50 p-3 lg:grid-cols-[minmax(0,1fr)_auto] lg:items-center">
                <div className="min-w-0">
                  <p className="font-semibold">
                    {skill.skill}
                    <span className={`ml-2 rounded-full px-2 py-0.5 text-xs font-semibold ${
                      skill.is_verified ? "bg-emerald-100 text-emerald-800" : "bg-amber-100 text-amber-900"
                    }`}>
                      {skill.is_verified ? "Verified" : "Unverified"}
                    </span>
                  </p>
                  <p className="mt-1 break-words text-xs text-gray-600 [overflow-wrap:anywhere]">Evidence: {skill.evidence_note}</p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={updatingSkill !== null}
                    onClick={() => requestProfileVerification("skill", skill)}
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
            Add employment, education, certification, project, or achievement facts manually, or use local CV
            and public portfolio onboarding to create suggestions. Facts remain unverified until you review
            them against the cited evidence. They are encrypted at rest. Do not include contact details, legal
            declarations, or other sensitive information.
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
              <li key={fact.id} className="grid min-w-0 gap-3 rounded-lg bg-gray-50 p-3 lg:grid-cols-[minmax(0,1fr)_auto] lg:items-start">
                <div className="min-w-0">
                  <p className="font-semibold">
                    <span className="break-words [overflow-wrap:anywhere]">{fact.fact}</span>
                    <span className={`ml-2 rounded-full px-2 py-0.5 text-xs font-semibold ${
                      fact.is_verified ? "bg-emerald-100 text-emerald-800" : "bg-amber-100 text-amber-900"
                    }`}>
                      {fact.is_verified ? "Verified" : "Unverified"}
                    </span>
                  </p>
                  <p className="mt-1 text-xs capitalize text-gray-600">{fact.fact_type}</p>
                  <p className="mt-1 break-words text-xs text-gray-600 [overflow-wrap:anywhere]">Evidence: {fact.evidence_note}</p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={updatingFact !== null}
                    onClick={() => requestProfileVerification("fact", fact)}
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
            pattern={"[A-Za-z0-9_\\-]+"}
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
              <div key={source.id} className="grid min-w-0 gap-3 rounded-xl border border-gray-200 p-4 lg:grid-cols-[minmax(0,1fr)_auto] lg:items-center">
                <div className="min-w-0">
                  <p className="font-semibold">{source.company_name}</p>
                  <p className="mt-1 text-xs text-gray-600">
                    Greenhouse · {source.jobs_count} listing(s) · {source.health_status}
                    {source.last_synced_at
                      ? ` · Last sync ${new Date(source.last_synced_at).toLocaleString()}`
                      : " · Never synced"}
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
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
              <label className="flex min-w-0 flex-col gap-1 text-sm font-medium sm:flex-row sm:items-center">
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
                  className="w-full min-w-0 max-w-full rounded-lg border border-gray-300 bg-white px-3 py-2 sm:w-auto"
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
                    <div className="flex min-w-0 flex-col justify-between gap-2 sm:flex-row sm:items-start">
                      <div className="min-w-0">
                        <p className="break-words font-semibold [overflow-wrap:anywhere]">{job.title}</p>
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
                        disabled={evaluatingJob !== null || preparingJob !== null}
                        onClick={() => evaluateJob(job)}
                        className="rounded-lg border border-blue-200 px-3 py-2 text-sm font-semibold text-blue-800 hover:bg-blue-50 disabled:opacity-50"
                      >
                        {evaluatingJob === job.id ? "Refreshing..." : job.evaluation ? "Refresh keyword coverage" : "Check keyword coverage"}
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
                              Profile keyword coverage: {job.evaluation.score === null ? "Unavailable" : `${job.evaluation.score}%`}
                            </span>
                            <span className="rounded-full bg-amber-100 px-2 py-0.5 text-xs font-semibold text-amber-900">
                              Dry run only
                            </span>
                            <span className="text-xs text-gray-600">
                              {job.evaluation.matched_evidence.length} of {job.evaluation.verified_skill_count} verified skills mentioned · evaluated {new Date(job.evaluation.evaluated_at).toLocaleDateString()}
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
                              Other verified skills not mentioned: {job.evaluation.missing_skills.slice(0, 12).join(", ")}
                              {job.evaluation.missing_skills.length > 12
                                ? `, and ${job.evaluation.missing_skills.length - 12} more`
                                : ""}
                            </p>
                          )}
                          {job.evaluation.missing_skills.length === 0
                            && job.evaluation.outcome !== "profile_incomplete"
                            && <p className="mt-1 text-gray-700">All verified profile skills were found in the listing.</p>}
                          <p className="mt-2 text-xs leading-5 text-gray-600">
                            This is the fraction of all verified profile skills that appear as exact phrases
                            anywhere in the listing, not a job-fit score. Use “Analyze requirements &amp; draft”
                            for a review-only, evidence-backed estimate. Neither result authorizes submission.
                          </p>
                        </div>
                      )}
                      <div className="mt-4 border-t border-gray-100 pt-4">
                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            disabled={preparingJob !== null || evaluatingJob !== null}
                            onClick={() => generatePreparation(job)}
                            className="inline-flex items-center gap-2 rounded-lg border border-violet-200 px-3 py-2 text-sm font-semibold text-violet-800 hover:bg-violet-50 disabled:opacity-50"
                          >
                            {preparingJob === job.id
                              ? <LoaderCircle className="h-4 w-4 animate-spin" />
                              : <Sparkles className="h-4 w-4" />}
                            {preparingJob === job.id ? "Analyzing..." : "Analyze requirements & draft"}
                          </button>
                          {job.latest_preparation && ["queued", "processing"].includes(job.latest_preparation.status) && (
                            <button
                              type="button"
                              disabled={preparingJob !== null}
                              onClick={() => refreshPreparation(job, job.latest_preparation)}
                              className="rounded-lg border border-gray-300 px-3 py-2 text-sm font-semibold text-gray-700 hover:bg-gray-50 disabled:opacity-50"
                            >
                              Refresh status
                            </button>
                          )}
                        </div>
                        <p className="mt-2 text-xs leading-5 text-gray-600">
                          Groq inference extracts explicit requirements from this public listing and compares them
                          with manually verified profile facts/skills only.
                          Common email, phone, street-address, and URL patterns in text are redacted first.
                          It does not train a model, read CV files or extracted CV text, or submit applications.
                          Drafts are encrypted and expire according to the configured retention period.
                        </p>
                        {job.latest_preparation && (
                          <div className="mt-3 rounded-lg border border-violet-100 bg-violet-50/60 p-4 text-sm">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-semibold">AI preparation: {job.latest_preparation.status}</span>
                              {job.latest_preparation.review_status && (
                                <span className="rounded-full bg-white px-2 py-0.5 text-xs font-semibold text-gray-700">
                                  Review: {job.latest_preparation.review_status}
                                </span>
                              )}
                              {job.latest_preparation.model && (
                                <span className="text-xs text-gray-600">{job.latest_preparation.model}</span>
                              )}
                            </div>
                            {job.latest_preparation.is_stale && (
                              <p role="status" className="mt-3 rounded-lg bg-amber-100 px-3 py-2 text-xs font-semibold text-amber-950">
                                The job or verified profile changed after this draft was generated. Generate a fresh draft before accepting it.
                              </p>
                            )}
                            {job.latest_preparation.error_message && (
                              <p role="alert" className="mt-3 text-sm text-red-800">
                                {job.latest_preparation.error_message}
                              </p>
                            )}
                            {job.latest_preparation.result && (
                              <div className="mt-4 space-y-4">
                                {job.latest_preparation.result.requirement_assessment
                                  && Array.isArray(job.latest_preparation.result.requirements) && (
                                    <section className="rounded-lg border border-violet-200 bg-white p-3">
                                      <h3 className="font-semibold">
                                        Requirement coverage (review-only estimate): {job.latest_preparation.result.requirement_assessment.score === null
                                          ? "Unavailable"
                                          : `${job.latest_preparation.result.requirement_assessment.score}/100`}
                                      </h3>
                                      <p className="mt-1 text-xs leading-5 text-gray-600">
                                        {job.latest_preparation.result.requirement_assessment.met_count} met ·{" "}
                                        {job.latest_preparation.result.requirement_assessment.partial_count} partially met ·{" "}
                                        {job.latest_preparation.result.requirement_assessment.not_proven_count} not proven
                                        {" "}across {job.latest_preparation.result.requirements.length} explicitly cited requirement(s).
                                        {job.latest_preparation.result.requirements.length === 0
                                          ? " No explicit requirements could be extracted from this listing."
                                          : ""}
                                        The model may miss requirements. This is not a probability or permission to apply;
                                        check the quotes and evidence before relying on it.
                                      </p>
                                      <ul className="mt-3 space-y-2">
                                        {job.latest_preparation.result.requirements.map((requirement, index) => (
                                          <li key={`${job.latest_preparation.id}-requirement-${index}`} className="rounded-lg bg-gray-50 p-3">
                                            <p className="font-medium">{requirement.requirement}</p>
                                            <p className="mt-1 text-xs capitalize text-gray-600">
                                              {requirement.priority} · {requirement.assessment.replaceAll("_", " ")}
                                            </p>
                                            <blockquote className="mt-2 border-l-2 border-gray-300 pl-3 text-xs leading-5 text-gray-700">
                                              Listing evidence: “{requirement.evidence_quote}”
                                            </blockquote>
                                            <p className="mt-2 break-words text-xs leading-5 text-gray-600">
                                              Profile evidence: {formatProfileEvidence(
                                                requirement.fact_ids,
                                                requirement.skill_ids,
                                                profileFacts,
                                                profileSkills,
                                              )}
                                            </p>
                                          </li>
                                        ))}
                                      </ul>
                                    </section>
                                  )}
                                <div>
                                  <h3 className="font-semibold">Job summary</h3>
                                  <p className="mt-1 whitespace-pre-line text-gray-700">
                                    {job.latest_preparation.result.job_summary}
                                  </p>
                                </div>
                                <div>
                                  <h3 className="font-semibold">Evidence-based fit points</h3>
                                  <ul className="mt-2 space-y-2">
                                    {job.latest_preparation.result.fit_points.map((point, index) => (
                                      <li key={`${job.latest_preparation.id}-fit-${index}`} className="rounded-lg bg-white p-3">
                                        <p>{point.analysis}</p>
                                        <p className="mt-2 text-xs leading-5 text-gray-600">
                                          Evidence: {[
                                            ...point.fact_ids.map((id) => {
                                              const fact = profileFacts.find((item) => item.id === id);
                                              return fact ? `Fact: ${fact.fact}` : `Fact #${id} unavailable`;
                                            }),
                                            ...point.skill_ids.map((id) => {
                                              const skill = profileSkills.find((item) => item.id === id);
                                              return skill ? `Skill: ${skill.skill}` : `Skill #${id} unavailable`;
                                            }),
                                          ].join("; ")}
                                        </p>
                                      </li>
                                    ))}
                                  </ul>
                                </div>
                                <div>
                                  <h3 className="font-semibold">Draft paragraphs</h3>
                                  <div className="mt-2 space-y-2">
                                    {job.latest_preparation.result.draft_paragraphs.map((paragraph, index) => (
                                      <div key={`${job.latest_preparation.id}-draft-${index}`} className="rounded-lg bg-white p-3">
                                        <p className="whitespace-pre-line">{paragraph.text}</p>
                                        <p className="mt-2 text-xs leading-5 text-gray-600">
                                          Evidence: {[
                                            ...paragraph.fact_ids.map((id) => {
                                              const fact = profileFacts.find((item) => item.id === id);
                                              return fact ? `Fact: ${fact.fact}` : `Fact #${id} unavailable`;
                                            }),
                                            ...paragraph.skill_ids.map((id) => {
                                              const skill = profileSkills.find((item) => item.id === id);
                                              return skill ? `Skill: ${skill.skill}` : `Skill #${id} unavailable`;
                                            }),
                                          ].join("; ")}
                                        </p>
                                      </div>
                                    ))}
                                  </div>
                                </div>
                                {job.latest_preparation.result.questions_for_admin.length > 0 && (
                                  <div>
                                    <h3 className="font-semibold">Questions to verify</h3>
                                    <ul className="mt-1 list-disc space-y-1 pl-5 text-gray-700">
                                      {job.latest_preparation.result.questions_for_admin.map((question, index) => (
                                        <li key={`${job.latest_preparation.id}-question-${index}`}>{question}</li>
                                      ))}
                                    </ul>
                                  </div>
                                )}
                                {job.latest_preparation.review_status === "pending" && (
                                  <div className="flex flex-wrap gap-2 border-t border-violet-100 pt-3">
                                    <button
                                      type="button"
                                      disabled={reviewingRun !== null || job.latest_preparation.is_stale}
                                      onClick={() => reviewPreparation(job, job.latest_preparation, "accepted")}
                                      className="rounded-lg bg-violet-700 px-3 py-2 text-sm font-semibold text-white hover:bg-violet-800 disabled:opacity-50"
                                    >
                                      {reviewingRun === job.latest_preparation.id ? "Saving review..." : "Accept draft (no submission)"}
                                    </button>
                                    <button
                                      type="button"
                                      disabled={reviewingRun !== null}
                                      onClick={() => reviewPreparation(job, job.latest_preparation, "rejected")}
                                      className="rounded-lg border border-gray-300 px-3 py-2 text-sm font-semibold text-gray-700 hover:bg-white disabled:opacity-50"
                                    >
                                      Reject draft
                                    </button>
                                  </div>
                                )}
                              </div>
                            )}
                          </div>
                        )}
                      </div>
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

      {verificationPending && (
        <dialog
          ref={verificationDialogRef}
          aria-labelledby="profile-verification-title"
          aria-describedby="profile-verification-description"
          onCancel={(event) => {
            event.preventDefault();
            setVerificationPending(null);
            setVerificationAcknowledged(false);
          }}
          onClick={(event) => {
            if (event.target === verificationDialogRef.current) {
              setVerificationPending(null);
              setVerificationAcknowledged(false);
            }
          }}
          className="fixed inset-0 m-auto max-h-[min(90dvh,40rem)] w-[min(34rem,calc(100%-2rem))] max-w-none overflow-y-auto rounded-2xl border border-slate-200 bg-white p-0 text-slate-900 shadow-2xl backdrop:bg-slate-950/60 backdrop:backdrop-blur-sm"
        >
          <div className="space-y-5 p-5 sm:p-6">
            <div className="flex items-start gap-4">
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-blue-50 text-blue-700">
                <ShieldCheck aria-hidden="true" className="h-6 w-6" />
              </span>
              <div>
                <h2 id="profile-verification-title" className="text-lg font-bold text-slate-900">
                  Verify this {verificationPending.kind}?
                </h2>
                <p id="profile-verification-description" className="mt-1 text-sm leading-6 text-slate-600">
                  Verified profile information can be used in match evaluations and may be sent to Groq with
                  a public listing for review-only preparation. Raw CV text is never sent, and no application
                  will be submitted.
                </p>
              </div>
            </div>

            <div className="space-y-3 rounded-xl border border-slate-200 bg-slate-50 p-4">
              <div>
                <p className="text-xs font-bold uppercase tracking-wide text-slate-500">
                  {verificationPending.kind === "skill" ? "Skill" : "Professional fact"}
                </p>
                <p className="mt-1 max-h-28 overflow-y-auto whitespace-pre-wrap break-words text-sm font-semibold text-slate-900">
                  {verificationPending.kind === "skill"
                    ? verificationPending.item.skill
                    : verificationPending.item.fact}
                </p>
              </div>
              <div className="border-t border-slate-200 pt-3">
                <p className="text-xs font-bold uppercase tracking-wide text-slate-500">Cited evidence</p>
                <p className="mt-1 max-h-20 overflow-y-auto break-words text-sm text-slate-700">
                  {verificationPending.item.evidence_note}
                </p>
              </div>
            </div>

            <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-blue-200 bg-blue-50/70 p-4">
              <input
                type="checkbox"
                checked={verificationAcknowledged}
                onChange={(event) => setVerificationAcknowledged(event.target.checked)}
                className="mt-0.5 h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
              />
              <span className="text-sm leading-6 text-blue-950">
                I checked the cited evidence and confirm this accurately describes my experience.
              </span>
            </label>

            <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
              <button
                type="button"
                onClick={() => {
                  setVerificationPending(null);
                  setVerificationAcknowledged(false);
                }}
                className="rounded-lg border border-slate-300 px-4 py-2.5 text-sm font-semibold text-slate-700 transition hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={
                  !verificationAcknowledged
                  || updatingSkill !== null
                  || updatingFact !== null
                }
                onClick={confirmProfileVerification}
                className="rounded-lg bg-blue-700 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-blue-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50"
              >
                Verify {verificationPending.kind}
              </button>
            </div>
          </div>
        </dialog>
      )}
    </section>
  );
}
