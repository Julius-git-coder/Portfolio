import { createElement, useEffect, useState } from "react";
import {
  ArrowDownRight,
  ArrowRight,
  ArrowUpRight,
  BriefcaseBusiness,
  CircleAlert,
  ExternalLink,
  MessageSquareText,
  ShieldAlert,
  Star,
} from "lucide-react";
import { adminApi } from "./api.js";
import { useToast } from "./ToastProvider.jsx";

function SummaryMetric({ label, value, caption, icon: Icon, tone }) {
  return (
    <article className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-sm font-medium text-slate-500">{label}</p>
          <p className="mt-2 text-3xl font-bold tracking-tight text-slate-950">{value}</p>
        </div>
        <span className={`flex h-10 w-10 items-center justify-center rounded-xl ${tone}`}>
          {createElement(Icon, { "aria-hidden": true, className: "h-5 w-5" })}
        </span>
      </div>
      <p className="mt-3 text-xs leading-5 text-slate-500">{caption}</p>
    </article>
  );
}

function RatingDistributionChart({ reviews }) {
  const distribution = [5, 4, 3, 2, 1].map((rating) => ({
    rating,
    count: reviews.filter((review) => Number(review.rating) === rating).length,
  }));
  const total = distribution.reduce((sum, item) => sum + item.count, 0);

  if (total === 0) {
    return (
      <div className="flex min-h-64 flex-col items-center justify-center rounded-xl bg-slate-50 px-6 text-center">
        <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-white text-slate-400 shadow-sm">
          <Star aria-hidden="true" className="h-6 w-6" />
        </span>
        <p className="mt-4 font-semibold text-slate-800">No review ratings yet</p>
        <p className="mt-1 max-w-sm text-sm leading-6 text-slate-500">
          Rating activity will appear here as portfolio reviews are submitted.
        </p>
      </div>
    );
  }

  const chart = { width: 680, height: 300, left: 48, right: 24, top: 24, bottom: 46 };
  const plotWidth = chart.width - chart.left - chart.right;
  const plotHeight = chart.height - chart.top - chart.bottom;
  const baseline = chart.top + plotHeight;
  const slotWidth = plotWidth / distribution.length;
  const barWidth = Math.min(54, slotWidth * 0.48);
  const maximumCount = Math.max(...distribution.map((item) => item.count));
  const scaleMaximum = Math.max(4, Math.ceil(maximumCount / 4) * 4);
  const ticks = Array.from({ length: 5 }, (_, index) => (scaleMaximum / 4) * index);

  return (
    <div>
      <div className="mb-3 flex items-center justify-between gap-3">
        <div>
          <p className="font-semibold text-slate-900">Rating distribution</p>
          <p className="mt-0.5 text-xs text-slate-500">Reviews grouped by star rating</p>
        </div>
        <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold text-slate-600">
          {total} {total === 1 ? "review" : "reviews"}
        </span>
      </div>

      <svg
        role="img"
        aria-labelledby="review-rating-chart-title review-rating-chart-description"
        viewBox={`0 0 ${chart.width} ${chart.height}`}
        className="h-auto w-full overflow-visible"
      >
        <title id="review-rating-chart-title">Review rating distribution</title>
        <desc id="review-rating-chart-description">
          {distribution.map(({ rating, count }) => `${rating} stars: ${count}`).join(", ")}.
        </desc>
        <defs>
          <linearGradient id="review-rating-bars" x1="0" x2="0" y1="0" y2="1">
            <stop offset="0%" stopColor="#4f46e5" />
            <stop offset="100%" stopColor="#2563eb" />
          </linearGradient>
        </defs>

        {ticks.map((tick) => {
          const y = baseline - (tick / scaleMaximum) * plotHeight;
          return (
            <g key={tick}>
              <line
                x1={chart.left}
                x2={chart.width - chart.right}
                y1={y}
                y2={y}
                stroke={tick === 0 ? "#cbd5e1" : "#e2e8f0"}
                strokeDasharray={tick === 0 ? undefined : "4 6"}
              />
              <text
                x={chart.left - 12}
                y={y + 4}
                textAnchor="end"
                className="fill-slate-400 text-[11px]"
              >
                {tick}
              </text>
            </g>
          );
        })}

        {distribution.map(({ rating, count }, index) => {
          const x = chart.left + slotWidth * index + (slotWidth - barWidth) / 2;
          const barHeight = (count / scaleMaximum) * plotHeight;
          const y = baseline - barHeight;

          return (
            <g key={rating}>
              <rect
                x={x}
                y={y}
                width={barWidth}
                height={barHeight}
                rx="10"
                fill="url(#review-rating-bars)"
              />
              <text
                x={x + barWidth / 2}
                y={Math.max(chart.top + 13, y - 10)}
                textAnchor="middle"
                className="fill-slate-700 text-xs font-semibold"
              >
                {count}
              </text>
              <text
                x={chart.left + slotWidth * index + slotWidth / 2}
                y={baseline + 28}
                textAnchor="middle"
                className="fill-slate-500 text-xs font-medium"
              >
                {rating} star{rating === 1 ? "" : "s"}
              </text>
            </g>
          );
        })}
      </svg>

      <ul className="sr-only">
        {distribution.map(({ rating, count }) => (
          <li key={rating}>{rating} stars: {count} reviews</li>
        ))}
      </ul>
    </div>
  );
}

export default function AdminOverview({
  reviews,
  reviewsLoading,
  reviewsError,
  onNavigate,
}) {
  const [careerAgent, setCareerAgent] = useState(null);
  const [careerAgentLoading, setCareerAgentLoading] = useState(true);
  const [careerAgentError, setCareerAgentError] = useState("");
  const { notify } = useToast();

  useEffect(() => {
    let active = true;

    adminApi("/admin/career-agent")
      .then((response) => {
        if (active) setCareerAgent(response);
      })
      .catch((error) => {
        if (active) {
          const message = error.message || "Career Agent summary is unavailable.";
          setCareerAgentError(message);
          notify(message, { type: "error" });
        }
      })
      .finally(() => {
        if (active) setCareerAgentLoading(false);
      });

    return () => {
      active = false;
    };
  }, [notify]);

  const averageRating = reviews.length
    ? (reviews.reduce((sum, review) => sum + (Number(review.rating) || 0), 0) / reviews.length).toFixed(1)
    : "0.0";
  const fiveStarReviews = reviews.filter((review) => Number(review.rating) === 5).length;
  const lowRatedReviews = reviews.filter((review) => Number(review.rating) <= 3).length;

  const careerAgentStatus = careerAgent?.controls?.emergency_stop
    ? "Emergency stop active"
    : careerAgent?.controls?.is_paused
      ? "Paused"
      : careerAgent?.execution?.ready
        ? "Ready"
        : "Setup required";
  const statusClass = careerAgent?.controls?.emergency_stop || !careerAgent?.execution?.ready
    ? "bg-amber-100 text-amber-900"
    : careerAgent.controls.is_paused
      ? "bg-slate-100 text-slate-700"
      : "bg-emerald-100 text-emerald-900";

  return (
    <main className="mx-auto w-full max-w-7xl pt-2">
      <header className="mb-8 flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <p className="text-sm font-semibold uppercase tracking-[0.16em] text-blue-700">
            Control center
          </p>
          <h1 className="mt-2 text-3xl font-extrabold tracking-tight text-slate-950 sm:text-4xl">
            Admin Overview
          </h1>
          <p className="mt-2 max-w-3xl text-sm leading-6 text-slate-600 sm:text-base">
            Key activity and readiness at a glance. Choose a workspace to manage its details.
          </p>
        </div>
        <div className="inline-flex w-fit items-center gap-2 rounded-full border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-600 shadow-sm">
          <span className="h-2 w-2 rounded-full bg-emerald-500" />
          Admin workspace
        </div>
      </header>

      <section aria-label="Review metrics" className="mb-6 grid grid-cols-2 gap-3 xl:grid-cols-4 sm:gap-4">
        <SummaryMetric
          label="Total reviews"
          value={reviewsLoading || reviewsError ? "—" : reviews.length}
          caption="All portfolio feedback"
          icon={MessageSquareText}
          tone="bg-blue-50 text-blue-700"
        />
        <SummaryMetric
          label="Average rating"
          value={reviewsLoading || reviewsError ? "—" : averageRating}
          caption="Across submitted ratings"
          icon={Star}
          tone="bg-amber-50 text-amber-700"
        />
        <SummaryMetric
          label="5-star reviews"
          value={reviewsLoading || reviewsError ? "—" : fiveStarReviews}
          caption="Highest-rated feedback"
          icon={ArrowUpRight}
          tone="bg-emerald-50 text-emerald-700"
        />
        <SummaryMetric
          label="3 stars or less"
          value={reviewsLoading || reviewsError ? "—" : lowRatedReviews}
          caption="Worth a closer look"
          icon={ArrowDownRight}
          tone="bg-rose-50 text-rose-700"
        />
      </section>

      <section aria-label="Workspace details" className="grid gap-5 xl:grid-cols-[minmax(0,1.65fr)_minmax(300px,0.85fr)]">
        <article className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
          {reviewsLoading ? (
            <div role="status" className="flex min-h-64 items-center justify-center text-sm text-slate-500">
              Loading review activity...
            </div>
          ) : reviewsError ? (
            <div className="flex min-h-64 flex-col items-center justify-center rounded-xl bg-slate-50 px-6 text-center">
              <CircleAlert aria-hidden="true" className="h-8 w-8 text-amber-600" />
              <p className="mt-3 font-semibold text-slate-800">Review chart unavailable</p>
              <p className="mt-1 text-sm text-slate-500">Reconnect to the API to load review activity.</p>
            </div>
          ) : (
            <RatingDistributionChart reviews={reviews} />
          )}

          <div className="mt-5 border-t border-slate-100 pt-4">
            <p className="text-sm leading-6 text-slate-500">
              The chart reflects the current review list; use Reviews to search, filter, inspect,
              or remove feedback.
            </p>
            <button
              type="button"
              onClick={() => onNavigate("reviews")}
              className="mt-3 inline-flex items-center gap-2 rounded-lg px-1 py-2 text-sm font-bold text-blue-700 hover:text-blue-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
            >
              Open Reviews
              <ArrowRight aria-hidden="true" className="h-4 w-4" />
            </button>
          </div>
        </article>

        <article className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
          <div className="border-b border-slate-100 bg-gradient-to-br from-indigo-50 via-white to-blue-50 p-5 sm:p-6">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-white text-indigo-700 shadow-sm">
                  <BriefcaseBusiness aria-hidden="true" className="h-5 w-5" />
                </span>
                <div>
                  <p className="text-xs font-semibold uppercase tracking-wide text-indigo-700">
                    Workspace
                  </p>
                  <h2 className="mt-1 text-lg font-bold text-slate-950">Career Agent</h2>
                </div>
              </div>
              <ArrowRight aria-hidden="true" className="mt-1 h-5 w-5 text-indigo-500" />
            </div>
            <p className="mt-4 text-sm leading-6 text-slate-600">
              Policy, official-source discovery, matching, and private CV management.
            </p>
          </div>

          <div className="space-y-5 p-5 sm:p-6">
            {careerAgentLoading ? (
              <p role="status" className="text-sm text-slate-500">Loading readiness...</p>
            ) : careerAgentError ? null : (
              <>
                <div className="flex items-center justify-between gap-3">
                  <span className="text-sm font-medium text-slate-500">Readiness</span>
                  <span className={`rounded-full px-3 py-1.5 text-xs font-bold ${statusClass}`}>
                    {careerAgentStatus}
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div className="rounded-xl bg-slate-50 p-3">
                    <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                      Future submission threshold
                    </p>
                    <p className="mt-1 text-xl font-bold text-slate-900">
                      {careerAgent.policy.minimum_match_score}<span className="text-sm text-slate-500">/100</span>
                    </p>
                  </div>
                  <div className="rounded-xl bg-slate-50 p-3">
                    <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                      Daily limit
                    </p>
                    <p className="mt-1 text-xl font-bold text-slate-900">
                      {careerAgent.policy.maximum_applications_per_day}
                    </p>
                  </div>
                </div>

                <div className="rounded-xl border border-amber-200 bg-amber-50 p-3">
                  <p className="flex items-center gap-2 text-sm font-semibold text-amber-950">
                    <ShieldAlert aria-hidden="true" className="h-4 w-4" />
                    {careerAgent.execution.blockers.length} setup blocker
                    {careerAgent.execution.blockers.length === 1 ? "" : "s"}
                  </p>
                  <p className="mt-1 text-xs leading-5 text-amber-900">
                    Discovery and matching are available; application submission is not enabled.
                  </p>
                </div>
              </>
            )}

            <button
              type="button"
              onClick={() => onNavigate("career-agent")}
              className="inline-flex w-full items-center justify-between rounded-xl bg-slate-950 px-4 py-3 text-sm font-bold text-white transition hover:bg-slate-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:ring-offset-2"
            >
              Open Career Agent
              <ArrowRight aria-hidden="true" className="h-4 w-4" />
            </button>
          </div>
        </article>
      </section>

      <section aria-labelledby="admin-quick-links-title" className="mt-6">
        <div className="mb-3">
          <h2 id="admin-quick-links-title" className="text-lg font-bold text-slate-950">
            Quick links
          </h2>
          <p className="mt-1 text-sm text-slate-500">
            Open the public-facing portfolio or reviews page.
          </p>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <a
            href="/"
            target="_blank"
            rel="noreferrer"
            className="group flex items-center justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm transition hover:border-blue-300 hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
          >
            <span>
              <span className="block font-semibold text-slate-900">View portfolio</span>
              <span className="mt-1 block text-sm text-slate-500">Open the public website</span>
            </span>
            <ExternalLink aria-hidden="true" className="h-5 w-5 shrink-0 text-slate-400 transition group-hover:text-blue-600" />
          </a>
          <a
            href="/review"
            target="_blank"
            rel="noreferrer"
            className="group flex items-center justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm transition hover:border-blue-300 hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
          >
            <span>
              <span className="block font-semibold text-slate-900">View public reviews</span>
              <span className="mt-1 block text-sm text-slate-500">See the public reviews page</span>
            </span>
            <ExternalLink aria-hidden="true" className="h-5 w-5 shrink-0 text-slate-400 transition group-hover:text-blue-600" />
          </a>
        </div>
      </section>
    </main>
  );
}
