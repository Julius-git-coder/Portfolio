import React, { useState, useEffect, useRef } from "react";
import { motion, AnimatePresence } from "framer-motion";
import {
  Lock,
  Trash2,
  Star,
  Search,
  Filter,
  ArrowLeft,
  ExternalLink,
  AlertTriangle,
  CheckCircle2,
  RefreshCw,
  Sparkles,
  Quote,
  X,
  Shield,
} from "lucide-react";
import { Link } from "react-router-dom";
import { adminApi, refreshCsrfToken } from "./api.js";
import AdminLayout from "./AdminLayout.jsx";
import AdminOverview from "./AdminOverview.jsx";
import CareerAgentDashboard from "./CareerAgentDashboard.jsx";
import AdminMfaGate from "./AdminMfaGate.jsx";
import PortfolioContentManager from "./PortfolioContentManager.jsx";

const formatDate = (date) => {
  if (!date) return "Recently";
  if (date?.toDate && typeof date.toDate === "function") {
    return date.toDate().toLocaleDateString("en-US", {
      year: "numeric",
      month: "short",
      day: "numeric",
    });
  }
  if (date instanceof Date) {
    return date.toLocaleDateString("en-US", {
      year: "numeric",
      month: "short",
      day: "numeric",
    });
  }
  if (typeof date === "string") {
    return new Date(date).toLocaleDateString("en-US", {
      year: "numeric",
      month: "short",
      day: "numeric",
    });
  }
  return "Recently";
};

const AdminReviews = () => {
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [authReady, setAuthReady] = useState(false);
  const [mfaStatus, setMfaStatus] = useState(null);
  const [email, setEmail] = useState(
    () => new URLSearchParams(window.location.search).get("email") || "daganajulius5@gmail.com",
  );
  const [password, setPassword] = useState("");
  const [authError, setAuthError] = useState("");
  const [authNotice, setAuthNotice] = useState("");
  const [isSigningIn, setIsSigningIn] = useState(false);
  const [isSendingReset, setIsSendingReset] = useState(false);
  const [resetToken, setResetToken] = useState(
    () => new URLSearchParams(window.location.search).get("token") || "",
  );
  const [resetPassword, setResetPassword] = useState("");
  const [resetPasswordConfirmation, setResetPasswordConfirmation] = useState("");
  const emailInputRef = useRef(null);
  const [reviews, setReviews] = useState([]);
  const [loading, setLoading] = useState(true);
  const [reviewsError, setReviewsError] = useState("");
  const [searchTerm, setSearchTerm] = useState("");
  const [ratingFilter, setRatingFilter] = useState("all");
  const [sortBy, setSortBy] = useState("newest");
  const [reviewToDelete, setReviewToDelete] = useState(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const [toastMessage, setToastMessage] = useState(null);
  const [activeSection, setActiveSection] = useState("overview");

  useEffect(() => {
    let active = true;
    const checkSession = async () => {
      try {
        await refreshCsrfToken();
        const session = await adminApi("/admin/session");
        if (active) {
          setMfaStatus(session.mfa_status);
          setIsAuthenticated(session.mfa_status === "verified");
        }
      } catch (error) {
        if (!active) return;
        setIsAuthenticated(false);
        if (error.status !== 401) {
          setAuthError("Unable to reach the admin API. Check the API server and try again.");
        }
      } finally {
        if (active) setAuthReady(true);
      }
    };
    void checkSession();
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    const handleMfaRequired = (event) => {
      setIsAuthenticated(false);
      setMfaStatus(event.detail === "mfa_setup_required" ? "setup_required" : "challenge_required");
    };
    window.addEventListener("admin:mfa-required", handleMfaRequired);
    return () => window.removeEventListener("admin:mfa-required", handleMfaRequired);
  }, []);

  useEffect(() => {
    if (!toastMessage) return;
    const timer = setTimeout(() => setToastMessage(null), 3000);
    return () => clearTimeout(timer);
  }, [toastMessage]);

  useEffect(() => {
    if (!isAuthenticated) return;
    setLoading(true);
    setReviewsError("");
    let active = true;
    adminApi("/admin/reviews")
      .then((list) => {
        if (active) setReviews(list);
      })
      .catch((error) => {
        console.error("Could not load reviews:", error);
        if (active) {
          setReviewsError(error.message || "Review summary is unavailable.");
          setToastMessage("Unable to load reviews. Check the API connection.");
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [isAuthenticated]);

  const handleLogin = async (e) => {
    e.preventDefault();
    setAuthError("");
    setAuthNotice("");

    if (resetToken) {
      await handlePasswordResetSubmit();
      return;
    }

    if (!emailInputRef.current?.reportValidity()) return;

    setIsSigningIn(true);

    try {
      const result = await adminApi("/admin/login", {
        method: "POST",
        body: { email: email.trim(), password },
      });
      await refreshCsrfToken();
      setPassword("");
      setMfaStatus(result.mfa_status);
      setIsAuthenticated(result.mfa_status === "verified");
      if (result.mfa_status === "verified") setToastMessage("Welcome back, Julius!");
    } catch (error) {
      console.error("Admin sign-in failed:", error);
      setAuthError(error.status === 429
        ? "Too many sign-in attempts. Wait a little and try again."
        : error.status === 422
          ? "The email or password is incorrect."
          : error.message || "Sign-in failed. Please try again.");
    } finally {
      setIsSigningIn(false);
    }
  };

  const handlePasswordReset = async () => {
    setAuthError("");
    setAuthNotice("");

    if (!emailInputRef.current?.reportValidity()) return;

    setIsSendingReset(true);
    try {
      await adminApi("/admin/password/forgot", {
        method: "POST",
        body: { email: email.trim() },
      });
      setAuthNotice("If an account exists for that email, a password reset link has been sent.");
    } catch (error) {
      console.error("Password reset request failed:", error);
      setAuthError(error.message || "Unable to send a reset email. Please try again.");
    } finally {
      setIsSendingReset(false);
    }
  };

  const handlePasswordResetSubmit = async () => {
    if (!emailInputRef.current?.reportValidity()) return;
    setIsSigningIn(true);
    try {
      await adminApi("/admin/password/reset", {
        method: "POST",
        body: {
          email: email.trim(),
          token: resetToken,
          password: resetPassword,
          password_confirmation: resetPasswordConfirmation,
        },
      });
      setResetToken("");
      setResetPassword("");
      setResetPasswordConfirmation("");
      setAuthNotice("Password updated. You can now sign in.");
      window.history.replaceState({}, "", window.location.pathname);
      await refreshCsrfToken();
    } catch (error) {
      console.error("Password reset failed:", error);
      setAuthError(error.status === 422
        ? error.message || "The reset link is invalid or the password does not meet the requirements."
        : error.message || "Unable to reset the password. Please try again.");
    } finally {
      setIsSigningIn(false);
    }
  };

  const handleCancelPasswordReset = () => {
    setResetToken("");
    setResetPassword("");
    setResetPasswordConfirmation("");
    setAuthError("");
    setAuthNotice("");
    window.history.replaceState({}, "", window.location.pathname);
  };

  const handleLogout = async () => {
    try {
      await adminApi("/admin/logout", { method: "POST" });
      await refreshCsrfToken();
      setIsAuthenticated(false);
      setMfaStatus(null);
      setReviews([]);
      return true;
    } catch (error) {
      console.error("Admin sign-out failed:", error);
      setToastMessage("Unable to sign out. Please try again.");
      return false;
    }
  };

  const handleDelete = async () => {
    if (!reviewToDelete) return;
    setIsDeleting(true);

    try {
      await adminApi(`/admin/reviews/${encodeURIComponent(reviewToDelete.id)}`, {
        method: "DELETE",
      });
      setReviews((current) => current.filter((review) => review.id !== reviewToDelete.id));
      setToastMessage(`Review by "${reviewToDelete.name}" was permanently deleted.`);
      setReviewToDelete(null);
    } catch (error) {
      console.error("Failed to delete review:", error);
      setToastMessage(error.message || "Failed to delete review. Please try again.");
    } finally {
      setIsDeleting(false);
    }
  };

  // Filter & Sort
  const filteredReviews = reviews
    .filter((r) => {
      const matchSearch =
        r.name?.toLowerCase().includes(searchTerm.toLowerCase()) ||
        r.role?.toLowerCase().includes(searchTerm.toLowerCase()) ||
        r.text?.toLowerCase().includes(searchTerm.toLowerCase());
      const matchRating =
        ratingFilter === "all"
          ? true
          : ratingFilter === "5"
          ? r.rating === 5
          : ratingFilter === "4"
          ? r.rating === 4
          : ratingFilter === "low"
          ? r.rating <= 3
          : true;
      return matchSearch && matchRating;
    })
    .sort((a, b) => {
      if (sortBy === "highest") return b.rating - a.rating;
      if (sortBy === "lowest") return a.rating - b.rating;
      return 0;
    });

  const averageRating = reviews.length
    ? (reviews.reduce((sum, r) => sum + (r.rating || 0), 0) / reviews.length).toFixed(1)
    : "0.0";
  const fiveStarsCount = reviews.filter((r) => r.rating === 5).length;
  const lowStarsCount = reviews.filter((r) => r.rating <= 3).length;

  if (!authReady) {
    return (
      <div className="min-h-screen bg-gray-950 text-white flex items-center justify-center">
        <p role="status" className="text-sm text-gray-300">
          Checking administrator session...
        </p>
      </div>
    );
  }

  if (!isAuthenticated && (mfaStatus === "setup_required" || mfaStatus === "challenge_required")) {
    return (
      <AdminMfaGate
        status={mfaStatus}
        onVerified={() => {
          setMfaStatus("verified");
          setIsAuthenticated(true);
          setToastMessage("Welcome back, Julius!");
        }}
        onLogout={handleLogout}
      />
    );
  }

  if (!isAuthenticated) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-gray-900 via-gray-950 to-black text-white flex items-center justify-center p-4">
        <motion.div
          initial={{ opacity: 0, scale: 0.95 }}
          animate={{ opacity: 1, scale: 1 }}
          className="w-full max-w-md bg-gray-900/80 border border-gray-800 rounded-3xl p-8 sm:p-10 shadow-2xl backdrop-blur-xl relative overflow-hidden"
        >
          <div className="absolute -top-24 -right-24 w-48 h-48 bg-blue-600/20 rounded-full blur-3xl pointer-events-none"></div>
          <div className="absolute -bottom-24 -left-24 w-48 h-48 bg-purple-600/20 rounded-full blur-3xl pointer-events-none"></div>

          <div className="text-center mb-8">
            <div className="w-16 h-16 rounded-2xl bg-gradient-to-br from-blue-600 to-purple-600 flex items-center justify-center mx-auto mb-4 shadow-lg shadow-blue-500/20">
              <Shield className="w-8 h-8 text-white" />
            </div>
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight mb-2">
              Reviews Management
            </h1>
            <p className="text-sm text-gray-400">
              {resetToken
                ? "Choose a new password for your administrator account."
                : "Sign in to manage portfolio reviews."}
            </p>
          </div>

          <form onSubmit={handleLogin} className="space-y-4">
            <div>
              <label htmlFor="admin-email" className="block text-xs font-semibold text-gray-400 uppercase tracking-wider mb-2">
                Administrator email
              </label>
              <input
                id="admin-email"
                ref={emailInputRef}
                type="email"
                autoComplete="username"
                required
                value={email}
                onChange={(e) => {
                  setEmail(e.target.value);
                  setAuthError("");
                  setAuthNotice("");
                }}
                className="w-full px-4 py-3.5 bg-gray-950 border border-gray-800 rounded-xl text-white placeholder-gray-500 focus:outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 transition-all"
              />
            </div>

            <div>
              <label htmlFor="admin-password" className="block text-xs font-semibold text-gray-400 uppercase tracking-wider mb-2">
                {resetToken ? "New password" : "Password"}
              </label>
              <div className="relative">
                <input
                  id="admin-password"
                  type="password"
                  autoComplete={resetToken ? "new-password" : "current-password"}
                  required
                  minLength={resetToken ? 12 : undefined}
                  value={resetToken ? resetPassword : password}
                  onChange={(e) => resetToken
                    ? setResetPassword(e.target.value)
                    : setPassword(e.target.value)}
                  className="w-full px-4 py-3.5 bg-gray-950 border border-gray-800 rounded-xl text-white placeholder-gray-500 focus:outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 transition-all"
                />
                <Lock className="w-4 h-4 text-gray-500 absolute right-4 top-1/2 -translate-y-1/2" />
              </div>
            </div>

            {resetToken && (
              <div>
                <label htmlFor="admin-password-confirmation" className="block text-xs font-semibold text-gray-400 uppercase tracking-wider mb-2">
                  Confirm new password
                </label>
                <div className="relative">
                  <input
                    id="admin-password-confirmation"
                    type="password"
                    autoComplete="new-password"
                    required
                    minLength={12}
                    value={resetPasswordConfirmation}
                    onChange={(e) => setResetPasswordConfirmation(e.target.value)}
                    className="w-full px-4 py-3.5 bg-gray-950 border border-gray-800 rounded-xl text-white placeholder-gray-500 focus:outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 transition-all"
                  />
                </div>
              </div>
            )}

            {!resetToken && (
              <div className="text-right">
                <button
                  type="button"
                  onClick={handlePasswordReset}
                  disabled={isSendingReset || isSigningIn}
                  className="text-sm font-medium text-blue-400 hover:text-blue-300 disabled:opacity-60"
                >
                  {isSendingReset ? "Sending reset link..." : "Forgot password?"}
                </button>
              </div>
            )}

            {resetToken && (
              <button
                type="button"
                onClick={handleCancelPasswordReset}
                className="text-sm font-medium text-blue-400 hover:text-blue-300"
              >
                Back to sign in
              </button>
            )}

            {authError && (
              <p role="alert" className="text-xs flex items-center gap-1 text-red-400">
                  <AlertTriangle className="w-3.5 h-3.5" />
                {authError}
              </p>
            )}

            {authNotice && (
              <p role="status" className="text-sm text-emerald-400">
                {authNotice}
              </p>
            )}

            <button
              type="submit"
              disabled={isSigningIn}
              className="w-full py-3.5 px-4 font-semibold rounded-xl shadow-lg transition-all duration-200 flex items-center justify-center gap-2 bg-gradient-to-r from-blue-600 to-purple-600 hover:from-blue-500 hover:to-purple-500 text-white shadow-blue-600/25 cursor-pointer hover:scale-[1.02] active:scale-[0.98] disabled:opacity-60 disabled:cursor-wait"
            >
              <Lock className="w-4 h-4" />
              {isSigningIn
                ? resetToken ? "Updating password..." : "Signing in..."
                : resetToken ? "Update password" : "Sign in securely"}
            </button>
          </form>

          <div className="mt-8 pt-6 border-t border-gray-800/80 text-center">
            <Link
              to="/"
              className="text-xs text-gray-400 hover:text-white transition-colors inline-flex items-center gap-1.5"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              Back to Portfolio
            </Link>
          </div>
        </motion.div>
      </div>
    );
  }

  // Authenticated Admin Dashboard
  return (
    <AdminLayout
      activeSection={activeSection}
      onNavigate={setActiveSection}
      onLogout={handleLogout}
    >
      {activeSection === "overview" ? (
        <AdminOverview
          reviews={reviews}
          reviewsLoading={loading}
          reviewsError={reviewsError}
          onNavigate={setActiveSection}
        />
      ) : activeSection === "career-agent" ? (
        <CareerAgentDashboard />
      ) : activeSection === "portfolio-content" ? (
        <PortfolioContentManager />
      ) : (
        <>
      {/* Main Content */}
      <main className="mx-auto w-full max-w-7xl pt-2">
        {/* Header Title */}
        <div className="mb-8">
          <h1 className="text-3xl sm:text-4xl font-extrabold text-gray-900 tracking-tight">
            Manage Client Reviews
          </h1>
          <p className="text-gray-500 text-base mt-1">
            Review, filter, inspect, and delete spam or negative reviews from your portfolio.
          </p>
        </div>

        {/* Stats Cards */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 sm:gap-6 mb-8">
          <div className="bg-white border border-gray-200/80 rounded-2xl p-5 shadow-xs">
            <p className="text-xs font-semibold text-gray-400 uppercase tracking-wider mb-1">
              Total Reviews
            </p>
            <p className="text-3xl font-extrabold text-gray-900">{reviews.length}</p>
            <p className="text-xs text-gray-500 mt-1">Stored in the portfolio database</p>
          </div>

          <div className="bg-white border border-gray-200/80 rounded-2xl p-5 shadow-xs">
            <p className="text-xs font-semibold text-gray-400 uppercase tracking-wider mb-1">
              Average Rating
            </p>
            <div className="flex items-center gap-2">
              <span className="text-3xl font-extrabold text-gray-900">{averageRating}</span>
              <Star className="w-6 h-6 fill-yellow-400 text-yellow-400" />
            </div>
            <p className="text-xs text-gray-500 mt-1">Overall client satisfaction</p>
          </div>

          <div className="bg-white border border-gray-200/80 rounded-2xl p-5 shadow-xs">
            <p className="text-xs font-semibold text-gray-400 uppercase tracking-wider mb-1">
              5-Star Reviews
            </p>
            <p className="text-3xl font-extrabold text-emerald-600">{fiveStarsCount}</p>
            <p className="text-xs text-gray-500 mt-1">Top tier ratings</p>
          </div>

          <div className="bg-white border border-gray-200/80 rounded-2xl p-5 shadow-xs">
            <p className="text-xs font-semibold text-gray-400 uppercase tracking-wider mb-1">
              ≤ 3 Stars (Low)
            </p>
            <p className="text-3xl font-extrabold text-amber-600">{lowStarsCount}</p>
            <p className="text-xs text-gray-500 mt-1">Review candidates to inspect</p>
          </div>
        </div>

        {/* Filter & Search Bar */}
        <div className="bg-white border border-gray-200 rounded-2xl p-4 sm:p-5 shadow-xs mb-6">
          <div className="flex flex-col md:flex-row gap-4 items-stretch md:items-center justify-between">
            {/* Search */}
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-gray-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Search by author, role, or review text..."
                className="w-full pl-10 pr-4 py-2.5 bg-gray-50 border border-gray-200 rounded-xl text-sm focus:outline-none focus:border-blue-500 focus:bg-white transition-all"
              />
              {searchTerm && (
                <button
                  onClick={() => setSearchTerm("")}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>

            {/* Filter Pills */}
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-bold text-gray-400 uppercase tracking-wider flex items-center gap-1">
                <Filter className="w-3.5 h-3.5" />
                Rating:
              </span>
              {[
                { label: "All", value: "all" },
                { label: "5 ★", value: "5" },
                { label: "4 ★", value: "4" },
                { label: "≤ 3 ★", value: "low" },
              ].map((f) => (
                <button
                  key={f.value}
                  onClick={() => setRatingFilter(f.value)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                    ratingFilter === f.value
                      ? "bg-blue-600 text-white shadow-xs"
                      : "bg-gray-100 text-gray-600 hover:bg-gray-200"
                  }`}
                >
                  {f.label}
                </button>
              ))}

              <div className="h-6 w-px bg-gray-200 mx-1 hidden sm:block"></div>

              {/* Sort */}
              <select
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value)}
                className="bg-gray-100 border border-transparent rounded-xl px-3 py-1.5 text-xs font-semibold text-gray-700 focus:outline-none focus:border-blue-500 cursor-pointer"
              >
                <option value="newest">Newest First</option>
                <option value="highest">Highest Rating</option>
                <option value="lowest">Lowest Rating</option>
              </select>
            </div>
          </div>
        </div>

        {/* Reviews List */}
        {loading ? (
          <div className="space-y-4">
            {[1, 2, 3].map((i) => (
              <div
                key={i}
                className="bg-white border border-gray-200 rounded-2xl p-6 shadow-xs animate-pulse"
              >
                <div className="flex items-center gap-3 mb-4">
                  <div className="w-12 h-12 rounded-full bg-gray-200"></div>
                  <div className="flex-1">
                    <div className="h-4 bg-gray-200 rounded w-48 mb-2"></div>
                    <div className="h-3 bg-gray-200 rounded w-28"></div>
                  </div>
                </div>
                <div className="h-4 bg-gray-200 rounded w-full mb-2"></div>
                <div className="h-4 bg-gray-200 rounded w-2/3"></div>
              </div>
            ))}
          </div>
        ) : filteredReviews.length === 0 ? (
          <div className="bg-white border border-gray-200 rounded-3xl p-12 text-center">
            <Quote className="w-12 h-12 text-gray-300 mx-auto mb-3" />
            <h3 className="text-lg font-bold text-gray-900 mb-1">No Reviews Found</h3>
            <p className="text-sm text-gray-500">
              {searchTerm || ratingFilter !== "all"
                ? "No reviews match your current search or filter criteria."
                : "No reviews have been submitted yet."}
            </p>
          </div>
        ) : (
          <div className="space-y-4">
            {filteredReviews.map((review) => (
              <motion.div
                key={review.id}
                layout
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                className="bg-white border border-gray-200/90 rounded-2xl p-6 sm:p-7 shadow-xs hover:shadow-md transition-shadow"
              >
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
                  {/* Left: User Info */}
                  <div className="flex items-start gap-4 flex-1">
                    <div className="w-12 h-12 rounded-full bg-gradient-to-br from-blue-500 to-purple-600 flex items-center justify-center text-white font-bold text-lg flex-shrink-0 shadow-sm">
                      {review.name?.charAt(0) || "U"}
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-2 mb-1">
                        <h3 className="font-bold text-gray-900 text-lg">{review.name}</h3>
                        <span className="text-xs font-medium text-gray-500">•</span>
                        <span className="text-xs font-medium text-gray-500">{review.role}</span>
                        <span className="text-xs font-mono bg-gray-100 text-gray-600 px-2 py-0.5 rounded">
                          {formatDate(review.date)}
                        </span>
                      </div>

                      {/* Stars */}
                      <div className="flex items-center gap-1 mb-3">
                        {[1, 2, 3, 4, 5].map((s) => (
                          <Star
                            key={s}
                            className={`w-4 h-4 ${
                              s <= (review.rating || 0)
                                ? "fill-yellow-400 text-yellow-400"
                                : "text-gray-200"
                            }`}
                          />
                        ))}
                        <span className="text-xs font-bold text-gray-600 ml-1.5">
                          {review.rating}/5
                        </span>
                      </div>

                      {/* Review Text */}
                      <p className="text-gray-700 leading-relaxed italic text-sm sm:text-base bg-gray-50/70 border border-gray-100 rounded-xl p-4">
                        "{review.text}"
                      </p>
                    </div>
                  </div>

                  {/* Right: Actions */}
                  <div className="flex sm:flex-col items-center sm:items-end justify-between sm:justify-start gap-2 pt-3 sm:pt-0 border-t sm:border-t-0 border-gray-100">
                    <button
                      onClick={() => setReviewToDelete(review)}
                      className="px-4 py-2 bg-red-50 hover:bg-red-100 text-red-600 hover:text-red-700 border border-red-200/80 rounded-xl text-xs font-bold flex items-center gap-1.5 transition-all duration-150 cursor-pointer hover:shadow-xs"
                      title="Permanently delete this review"
                    >
                      <Trash2 className="w-4 h-4" />
                      Delete Review
                    </button>

                    <Link
                      to={`/review?id=${review.id}`}
                      target="_blank"
                      className="text-xs text-blue-600 hover:text-blue-700 font-semibold inline-flex items-center gap-1 hover:underline px-2 py-1"
                    >
                      View on site
                      <ExternalLink className="w-3 h-3" />
                    </Link>
                  </div>
                </div>
              </motion.div>
            ))}
          </div>
        )}
      </main>

      {/* Delete Confirmation Modal */}
      <AnimatePresence>
        {reviewToDelete && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs">
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="bg-white rounded-3xl p-6 sm:p-8 max-w-md w-full shadow-2xl border border-gray-100 relative"
            >
              <div className="w-14 h-14 rounded-2xl bg-red-100 text-red-600 flex items-center justify-center mx-auto mb-4">
                <AlertTriangle className="w-7 h-7" />
              </div>

              <h3 className="text-xl font-bold text-gray-900 text-center mb-2">
                Delete this review?
              </h3>
              <p className="text-sm text-gray-500 text-center mb-6">
                This action is permanent and cannot be undone. It will be immediately removed from the database and your live portfolio.
              </p>

              {/* Excerpt */}
              <div className="bg-gray-50 border border-gray-100 rounded-xl p-4 mb-6">
                <p className="text-xs font-bold text-gray-900 mb-1">
                  {reviewToDelete.name} ({reviewToDelete.role})
                </p>
                <p className="text-xs text-gray-600 italic line-clamp-3">
                  "{reviewToDelete.text}"
                </p>
              </div>

              <div className="flex gap-3">
                <button
                  type="button"
                  disabled={isDeleting}
                  onClick={() => setReviewToDelete(null)}
                  className="flex-1 py-3 px-4 border border-gray-200 text-gray-700 font-bold rounded-xl hover:bg-gray-50 transition-colors disabled:opacity-50 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={isDeleting}
                  onClick={handleDelete}
                  className="flex-1 py-3 px-4 bg-red-600 hover:bg-red-700 text-white font-bold rounded-xl shadow-lg shadow-red-600/25 transition-all duration-150 disabled:opacity-50 cursor-pointer flex items-center justify-center gap-2"
                >
                  {isDeleting ? (
                    <>
                      <RefreshCw className="w-4 h-4 animate-spin" />
                      Deleting...
                    </>
                  ) : (
                    <>
                      <Trash2 className="w-4 h-4" />
                      Delete
                    </>
                  )}
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Floating Toast Notification */}
      <AnimatePresence>
        {toastMessage && (
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 20 }}
            className="fixed bottom-6 right-6 z-50 bg-gray-900 text-white px-5 py-3 rounded-2xl shadow-xl flex items-center gap-3 border border-gray-800"
          >
            <CheckCircle2 className="w-5 h-5 text-emerald-400" />
            <span className="text-sm font-semibold">{toastMessage}</span>
          </motion.div>
        )}
      </AnimatePresence>
        </>
      )}
    </AdminLayout>
  );
};

export default AdminReviews;
