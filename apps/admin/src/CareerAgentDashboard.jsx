import { useEffect, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  LoaderCircle,
  Pause,
  Play,
  Save,
  ShieldAlert,
} from "lucide-react";
import { adminApi } from "./api.js";
import CareerAgentSources from "./CareerAgentSources.jsx";
import CareerAgentDocuments from "./CareerAgentDocuments.jsx";
import { useConfirm, useToast } from "./ToastProvider.jsx";

const editablePolicyFields = [
  "minimum_match_score",
  "minimum_employer_verification",
  "maximum_applications_per_day",
  "automatic_cv_selection_enabled",
  "automatic_cover_letter_generation_enabled",
  "automatic_submission_enabled",
  "whatsapp_alerts_enabled",
  "email_alerts_enabled",
];

const booleanFields = [
  ["automatic_cv_selection_enabled", "Select the best verified CV automatically"],
  ["automatic_cover_letter_generation_enabled", "Generate tailored cover letters"],
  ["automatic_submission_enabled", "Submit automatically when every policy gate passes"],
  ["whatsapp_alerts_enabled", "WhatsApp alerts (only when configured)"],
  ["email_alerts_enabled", "Email alerts (only when configured)"],
];

function Toggle({ checked, label, onChange }) {
  return (
    <label className="flex items-start gap-3 rounded-xl border border-gray-200 bg-white p-4">
      <input
        type="checkbox"
        checked={checked}
        onChange={(event) => onChange(event.target.checked)}
        className="mt-1 h-4 w-4 accent-blue-600"
      />
      <span className="text-sm font-medium text-gray-800">{label}</span>
    </label>
  );
}

export default function CareerAgentDashboard() {
  const [policy, setPolicy] = useState(null);
  const [controls, setControls] = useState(null);
  const [execution, setExecution] = useState(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [isUpdatingControls, setIsUpdatingControls] = useState(false);
  const confirm = useConfirm();
  const { notify } = useToast();

  useEffect(() => {
    let active = true;

    adminApi("/admin/career-agent")
      .then((response) => {
        if (!active) return;
        setPolicy(response.policy);
        setControls(response.controls);
        setExecution(response.execution);
      })
      .catch((requestError) => {
        if (active) {
          notify(requestError.message || "Could not load career-agent settings.", { type: "error" });
        }
      })
      .finally(() => {
        if (active) setIsLoading(false);
      });

    return () => {
      active = false;
    };
  }, [notify]);

  const updatePolicyField = (field, value) => {
    setPolicy((current) => ({ ...current, [field]: value }));
  };

  const savePolicy = async (event) => {
    event.preventDefault();
    setIsSaving(true);

    try {
      const body = Object.fromEntries(
        editablePolicyFields.map((field) => [field, policy[field]]),
      );
      body.sensitive_question_handling = policy.sensitive_question_handling;
      body.unsupported_method_handling = policy.unsupported_method_handling;

      const response = await adminApi("/admin/career-agent/policy", {
        method: "PUT",
        body,
      });
      setPolicy(response.policy);
      notify(`Policy version ${response.policy.version} saved.`);
    } catch (requestError) {
      notify(requestError.message || "Could not save policy settings.", { type: "error" });
    } finally {
      setIsSaving(false);
    }
  };

  const updateControls = async (nextControls, confirmEmergencyStop = false) => {
    if (confirmEmergencyStop) {
      const activating = nextControls.emergency_stop;
      const accepted = await confirm({
        title: activating ? "Activate emergency stop?" : "Clear emergency stop?",
        description: activating
          ? "This will block all automated application submissions until the emergency stop is cleared."
          : "Policy-qualified submissions will be allowed again. Verify your policy and integrations before continuing.",
        confirmLabel: activating ? "Activate stop" : "Clear stop",
        variant: activating ? "danger" : "warning",
      });
      if (!accepted) return;
    }

    setIsUpdatingControls(true);
    try {
      const response = await adminApi("/admin/career-agent/controls", {
        method: "PATCH",
        body: nextControls,
      });
      setControls(response.controls);
      notify(response.controls.emergency_stop
        ? "Emergency stop is active."
        : response.controls.is_paused
          ? "Career-agent processing is paused."
          : "Control settings updated.");
    } catch (requestError) {
      notify(requestError.message || "Could not update career-agent controls.", { type: "error" });
    } finally {
      setIsUpdatingControls(false);
    }
  };

  return (
    <main className="mx-auto w-full max-w-7xl space-y-6">
        <section>
          <h1 className="text-3xl font-extrabold tracking-tight">Autonomous application controls</h1>
          <p className="mt-2 max-w-3xl text-sm leading-6 text-gray-600">
            When an authorized submission adapter is connected, policy-qualified applications
            will not require individual approval. Unsupported, sensitive, or uncertain cases
            must be routed to an exception instead.
          </p>
        </section>

        {isLoading ? (
          <div role="status" className="flex items-center gap-2 rounded-2xl bg-white p-6 text-gray-600 shadow-sm">
            <LoaderCircle className="h-4 w-4 animate-spin" />
            Loading career-agent settings...
          </div>
        ) : policy && controls && execution ? (
          <>
            <section className="grid gap-4 lg:grid-cols-[1fr_1.4fr]">
              <div className="rounded-2xl border border-gray-200 bg-white p-5 shadow-sm">
                <div className="flex items-start justify-between gap-4">
                  <div>
                    <h2 className="font-bold">Runtime status</h2>
                    <p className="mt-1 text-sm text-gray-600">
                      Policy version {policy.version}
                    </p>
                  </div>
                  <span className={`rounded-full px-3 py-1 text-xs font-bold ${
                    execution.ready
                      ? "bg-emerald-100 text-emerald-800"
                      : "bg-amber-100 text-amber-900"
                  }`}>
                    {execution.ready ? "Ready" : "Not configured"}
                  </span>
                </div>
                <ul className="mt-4 space-y-2 text-sm text-gray-700">
                  {execution.blockers.map((blocker) => (
                    <li key={blocker} className="flex gap-2">
                      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
                      {blocker}
                    </li>
                  ))}
                </ul>
                <p className="mt-4 rounded-lg bg-gray-50 p-3 text-xs leading-5 text-gray-600">
                  Configured Greenhouse boards sync daily and refresh profile-keyword coverage
                  when the Laravel scheduler is running. Evidence-backed requirement estimates
                  are generated per listing on request. Application submission is not connected.
                  CV documents support local text preview and section-based suggestion
                  extraction; imported profile entries still require manual review and
                  verification.
                </p>
              </div>

              <div className="rounded-2xl border border-gray-200 bg-white p-5 shadow-sm">
                <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
                  <div>
                    <h2 className="font-bold">Pause and emergency stop</h2>
                    <p className="mt-1 text-sm text-gray-600">
                      Emergency stop blocks every automated submission regardless of policy.
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      disabled={isUpdatingControls}
                      onClick={() => updateControls({
                        is_paused: !controls.is_paused,
                        emergency_stop: controls.emergency_stop,
                      })}
                      className="inline-flex items-center gap-2 rounded-lg border border-gray-300 px-3 py-2 text-sm font-semibold hover:bg-gray-50 disabled:opacity-50"
                    >
                      {controls.is_paused
                        ? <Play className="h-4 w-4" />
                        : <Pause className="h-4 w-4" />}
                      {controls.is_paused ? "Resume" : "Pause"}
                    </button>
                    <button
                      type="button"
                      disabled={isUpdatingControls}
                      onClick={() => updateControls({
                        is_paused: controls.is_paused,
                        emergency_stop: !controls.emergency_stop,
                      }, true)}
                      className={`inline-flex items-center gap-2 rounded-lg px-3 py-2 text-sm font-bold text-white disabled:opacity-50 ${
                        controls.emergency_stop
                          ? "bg-gray-800 hover:bg-gray-900"
                          : "bg-red-600 hover:bg-red-700"
                      }`}
                    >
                      <ShieldAlert className="h-4 w-4" />
                      {controls.emergency_stop ? "Clear stop" : "Emergency stop"}
                    </button>
                  </div>
                </div>
                <p className="mt-4 text-xs text-gray-500">
                  Current state: {controls.emergency_stop
                    ? "Emergency stop active"
                    : controls.is_paused
                      ? "Paused"
                      : "Not paused"}
                </p>
              </div>
            </section>

            <form onSubmit={savePolicy} className="space-y-6 rounded-2xl border border-gray-200 bg-white p-5 shadow-sm sm:p-7">
              <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
                <div>
                  <h2 className="text-xl font-bold">Application policy</h2>
                  <p className="mt-1 text-sm text-gray-600">
                    Changes create a new policy version and are recorded in the audit history.
                  </p>
                </div>
                <button
                  type="submit"
                  disabled={isSaving || isUpdatingControls}
                  className="inline-flex items-center justify-center gap-2 rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-bold text-white hover:bg-blue-700 disabled:cursor-wait disabled:opacity-60"
                >
                  {isSaving
                    ? <LoaderCircle className="h-4 w-4 animate-spin" />
                    : <Save className="h-4 w-4" />}
                  {isSaving ? "Saving..." : "Save policy"}
                </button>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <label className="space-y-2">
                  <span className="block text-sm font-semibold">Future submission threshold (0–100)</span>
                  <input
                    type="number"
                    min="0"
                    max="100"
                    required
                    value={policy.minimum_match_score}
                    onChange={(event) => updatePolicyField("minimum_match_score", Number(event.target.value))}
                    className="w-full rounded-lg border border-gray-300 px-3 py-2.5 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-100"
                  />
                  <span className="block text-xs leading-5 text-gray-500">
                    Informational only: review-only requirement estimates never submit applications.
                  </span>
                </label>
                <label className="space-y-2">
                  <span className="block text-sm font-semibold">Maximum external attempts per day</span>
                  <input
                    type="number"
                    min="1"
                    max="50"
                    required
                    value={policy.maximum_applications_per_day}
                    onChange={(event) => updatePolicyField("maximum_applications_per_day", Number(event.target.value))}
                    className="w-full rounded-lg border border-gray-300 px-3 py-2.5 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-100"
                  />
                </label>
                <label className="space-y-2 sm:col-span-2">
                  <span className="block text-sm font-semibold">Minimum employer verification</span>
                  <select
                    value={policy.minimum_employer_verification}
                    onChange={(event) => updatePolicyField("minimum_employer_verification", event.target.value)}
                    className="w-full rounded-lg border border-gray-300 bg-white px-3 py-2.5 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-100"
                  >
                    <option value="verified_or_sufficiently_evidenced">
                      Verified or sufficiently evidenced as legitimate
                    </option>
                    <option value="verified_only">Verified only</option>
                  </select>
                </label>
              </div>

              <div className="grid gap-3 md:grid-cols-2">
                {booleanFields.map(([field, label]) => (
                  <Toggle
                    key={field}
                    checked={policy[field]}
                    label={label}
                    onChange={(value) => updatePolicyField(field, value)}
                  />
                ))}
              </div>

              <div className="grid gap-4 border-t border-gray-100 pt-5 sm:grid-cols-3">
                <div className="rounded-xl bg-blue-50 p-4">
                  <p className="text-sm font-bold text-blue-950">Duplicate prevention</p>
                  <p className="mt-1 text-sm text-blue-900">
                    Always enforced as a safety rule and cannot be disabled.
                  </p>
                </div>
                <div className="rounded-xl bg-amber-50 p-4">
                  <p className="text-sm font-bold text-amber-950">Sensitive questions</p>
                  <p className="mt-1 text-sm text-amber-900">
                    Always route to a manual exception. This safety rule cannot be disabled here.
                  </p>
                </div>
                <div className="rounded-xl bg-amber-50 p-4">
                  <p className="text-sm font-bold text-amber-950">Unsupported methods</p>
                  <p className="mt-1 text-sm text-amber-900">
                    Always route to a manual exception; no CAPTCHA or access-control bypasses.
                  </p>
                </div>
              </div>
            </form>

            <div className="flex items-start gap-3 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-900">
              <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0" />
              <p>
                The application threshold is reserved for a future authorized submission
                adapter. Requirement estimates and generated text are review-only and cannot
                trigger an application.
              </p>
            </div>
          </>
        ) : null}
        {!isLoading && <CareerAgentDocuments />}
        {!isLoading && <CareerAgentSources />}
    </main>
  );
}
