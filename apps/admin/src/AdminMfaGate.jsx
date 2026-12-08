import { useState } from "react";
import { KeyRound, Lock, ShieldCheck } from "lucide-react";
import { adminApi, refreshCsrfToken } from "./api.js";

const AdminMfaGate = ({ status, onVerified, onLogout }) => {
  const [mode, setMode] = useState(status === "setup_required" ? "setup" : "challenge");
  const [setup, setSetup] = useState(null);
  const [code, setCode] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [recoveryCodes, setRecoveryCodes] = useState([]);
  const [codesSaved, setCodesSaved] = useState(false);

  const beginSetup = async () => {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      setSetup(await adminApi("/admin/mfa/setup", { method: "POST", body: {} }));
    } catch (requestError) {
      setError(requestError.message || "Unable to start authenticator setup.");
    } finally {
      setBusy(false);
    }
  };

  const confirmSetup = async (event) => {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      const result = await adminApi("/admin/mfa/confirm", {
        method: "POST",
        body: { code },
      });
      await refreshCsrfToken();
      setCode("");
      setRecoveryCodes(result.recovery_codes);
      setMode("recovery_codes");
    } catch (requestError) {
      setError(requestError.message || "Authenticator confirmation failed.");
    } finally {
      setBusy(false);
    }
  };

  const verifyChallenge = async (event) => {
    event.preventDefault();
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const body = mode === "recovery" ? { recovery_code: code } : { code };
      const result = await adminApi("/admin/mfa/challenge", { method: "POST", body });
      await refreshCsrfToken();
      setCode("");
      if (result.mfa_status === "setup_required") {
        setSetup(null);
        setMode("setup");
        setNotice(result.message || "Set up a new authenticator to continue.");
        return;
      }
      onVerified();
    } catch (requestError) {
      setError(requestError.message || "The verification code was not accepted.");
    } finally {
      setBusy(false);
    }
  };

  const acknowledgeRecoveryCodes = () => {
    setRecoveryCodes([]);
    onVerified();
  };

  return (
    <main className="min-h-screen bg-gradient-to-br from-gray-900 via-gray-950 to-black text-white flex items-center justify-center p-4">
      <section className="w-full max-w-lg rounded-3xl border border-gray-800 bg-gray-900/90 p-7 shadow-2xl sm:p-10">
        <div className="mb-7 text-center">
          <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-blue-600/15 text-blue-300">
            {mode === "challenge" || mode === "recovery"
              ? <Lock aria-hidden="true" className="h-7 w-7" />
              : <ShieldCheck aria-hidden="true" className="h-7 w-7" />}
          </div>
          <h1 className="text-2xl font-bold">
            {mode === "challenge" && "Verify your identity"}
            {mode === "recovery" && "Use a recovery code"}
            {mode === "setup" && "Secure your administrator account"}
            {mode === "recovery_codes" && "Save your recovery codes"}
          </h1>
          <p className="mt-2 text-sm text-gray-400">
            {mode === "challenge" && "Enter the current code from your authenticator app."}
            {mode === "recovery" && "A recovery code works once and will require setting up a new authenticator."}
            {mode === "setup" && "Set up a time-based one-time password (TOTP) authenticator before continuing."}
            {mode === "recovery_codes" && "Keep these codes somewhere private. Each code can be used once to replace your authenticator."}
          </p>
        </div>

        {mode === "setup" && (
          <div className="space-y-5">
            {!setup ? (
              <button
                type="button"
                onClick={beginSetup}
                disabled={busy}
                className="w-full rounded-xl bg-blue-600 px-4 py-3 font-semibold hover:bg-blue-500 disabled:opacity-60"
              >
                {busy ? "Preparing setup..." : "Generate authenticator setup key"}
              </button>
            ) : (
              <>
                <div className="rounded-xl border border-gray-700 bg-gray-950 p-4">
                  <p className="text-xs font-semibold uppercase tracking-wide text-gray-400">Account</p>
                  <p className="mt-1 break-all text-sm">{setup.account}</p>
                  <p className="mt-4 text-xs font-semibold uppercase tracking-wide text-gray-400">Issuer</p>
                  <p className="mt-1 text-sm">{setup.issuer}</p>
                  <p className="mt-4 text-xs font-semibold uppercase tracking-wide text-gray-400">Setup key</p>
                  <code className="mt-1 block break-all text-lg font-semibold tracking-wider text-blue-200">
                    {setup.secret}
                  </code>
                  <p className="mt-3 text-xs leading-relaxed text-gray-400">
                    Add this account in your authenticator app using the key above, time-based codes, and the displayed issuer.
                  </p>
                </div>
                <form onSubmit={confirmSetup} className="space-y-4">
                  <label htmlFor="mfa-setup-code" className="block text-sm font-medium text-gray-300">
                    Enter the six-digit code from the app
                  </label>
                  <input
                    id="mfa-setup-code"
                    type="text"
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    pattern="[0-9]{6}"
                    maxLength={6}
                    required
                    value={code}
                    onChange={(event) => setCode(event.target.value.replace(/\D/g, "").slice(0, 6))}
                    className="w-full rounded-xl border border-gray-700 bg-gray-950 px-4 py-3 text-center text-xl tracking-[0.4em] focus:border-blue-500 focus:outline-none"
                  />
                  <button
                    type="submit"
                    disabled={busy || code.length !== 6}
                    className="w-full rounded-xl bg-blue-600 px-4 py-3 font-semibold hover:bg-blue-500 disabled:opacity-60"
                  >
                    {busy ? "Verifying..." : "Verify and enable MFA"}
                  </button>
                </form>
              </>
            )}
          </div>
        )}

        {(mode === "challenge" || mode === "recovery") && (
          <form onSubmit={verifyChallenge} className="space-y-4">
            <label htmlFor="mfa-challenge-code" className="block text-sm font-medium text-gray-300">
              {mode === "recovery" ? "Recovery code" : "Authenticator code"}
            </label>
            <input
              id="mfa-challenge-code"
              type="text"
              inputMode={mode === "recovery" ? "text" : "numeric"}
              autoComplete="one-time-code"
              pattern={mode === "recovery" ? "[A-Fa-f0-9]{24}" : "[0-9]{6}"}
              maxLength={mode === "recovery" ? 24 : 6}
              required
              value={code}
              onChange={(event) => setCode(mode === "recovery"
                ? event.target.value.replace(/[^a-fA-F0-9]/g, "").slice(0, 24).toUpperCase()
                : event.target.value.replace(/\D/g, "").slice(0, 6))}
              className="w-full rounded-xl border border-gray-700 bg-gray-950 px-4 py-3 text-center text-xl tracking-[0.4em] focus:border-blue-500 focus:outline-none"
            />
            <button
              type="submit"
              disabled={busy || code.length !== (mode === "recovery" ? 24 : 6)}
              className="w-full rounded-xl bg-blue-600 px-4 py-3 font-semibold hover:bg-blue-500 disabled:opacity-60"
            >
              {busy ? "Verifying..." : "Continue"}
            </button>
            <button
              type="button"
              onClick={() => {
                setCode("");
                setError("");
                setMode(mode === "recovery" ? "challenge" : "recovery");
              }}
              className="w-full py-2 text-sm text-blue-300 hover:text-blue-200"
            >
              {mode === "recovery" ? "Use authenticator app instead" : "Use a recovery code instead"}
            </button>
          </form>
        )}

        {mode === "recovery_codes" && (
          <div className="space-y-5">
            <ul aria-label="One-time recovery codes" className="grid grid-cols-2 gap-2 rounded-xl border border-gray-700 bg-gray-950 p-4 font-mono text-sm">
              {recoveryCodes.map((recoveryCode) => (
                <li key={recoveryCode} className="break-all">{recoveryCode}</li>
              ))}
            </ul>
            <label className="flex items-start gap-3 text-sm text-gray-300">
              <input
                type="checkbox"
                checked={codesSaved}
                onChange={(event) => setCodesSaved(event.target.checked)}
                className="mt-1 accent-blue-500"
              />
              I have saved these recovery codes in a private place.
            </label>
            <button
              type="button"
              onClick={acknowledgeRecoveryCodes}
              disabled={!codesSaved}
              className="w-full rounded-xl bg-blue-600 px-4 py-3 font-semibold hover:bg-blue-500 disabled:cursor-not-allowed disabled:opacity-60"
            >
              Continue to dashboard
            </button>
          </div>
        )}

        {notice && <p role="status" className="mt-4 text-sm text-amber-300">{notice}</p>}
        {error && <p role="alert" className="mt-4 text-sm text-red-300">{error}</p>}

        <div className="mt-7 flex items-center justify-between border-t border-gray-800 pt-5">
          {mode === "setup" && setup ? (
            <button
              type="button"
              onClick={() => {
                setSetup(null);
                setCode("");
                setError("");
              }}
              className="text-sm text-gray-400 hover:text-white"
            >
              Generate a new key
            </button>
          ) : <span />}
          <button
            type="button"
            onClick={onLogout}
            className="inline-flex items-center gap-2 text-sm text-gray-400 hover:text-white"
          >
            <KeyRound aria-hidden="true" className="h-4 w-4" />
            Sign out
          </button>
        </div>
      </section>
    </main>
  );
};

export default AdminMfaGate;
