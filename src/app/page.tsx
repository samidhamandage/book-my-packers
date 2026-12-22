import Link from "next/link";
import {
  ArrowRight,
  BarChart3,
  ClipboardCheck,
  Database,
  Lock,
  RefreshCw,
  ShieldCheck,
  Wrench,
} from "lucide-react";

const DISTRIBUTION_CARDS = [
  {
    code: "SERVICE 1",
    title: "Home & Local Shifting",
    mandatory: "Provider 1",
    optional: "2 from Providers 2, 3, 4",
    badge: "1 Mandatory + 2 Rotating",
  },
  {
    code: "SERVICE 2",
    title: "Office & Commercial Relocation",
    mandatory: "Provider 5",
    optional: "2 from Providers 6, 7, 8",
    badge: "1 Mandatory + 2 Rotating",
  },
  {
    code: "SERVICE 3",
    title: "Intercity & Vehicle Transport",
    mandatory: "Providers 1 & 4",
    optional: "1 from Providers 2, 3, 5, 6, 7, 8",
    badge: "2 Mandatory + 1 Rotating",
  },
];

const GUARANTEES = [
  {
    icon: Database,
    title: "MongoDB Transactions",
    description:
      "Every allocation commits all 3 provider quota increments, lead assignments, and rotation cursor updates atomically.",
  },
  {
    icon: RefreshCw,
    title: "Persistent Fair Rotation",
    description:
      "Optional provider round-robin cursors live in MongoDB so fair rotation survives server restarts and deployments.",
  },
  {
    icon: ShieldCheck,
    title: "Strict Quota & Duplicate Protection",
    description:
      "Compound unique indexes block duplicate enquiries and assignments, while atomic updates enforce the 10-lead monthly cap.",
  },
  {
    icon: Lock,
    title: "HMAC-Verified Webhooks",
    description:
      "Subscriptions stay pending until a valid HMAC-SHA256 webhook arrives. Duplicate event IDs never reset quota twice.",
  },
];

export default function HomePage() {
  return (
    <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8 lg:py-16">
      {/* Hero */}
      <section className="rounded-2xl border border-slate-200 bg-white px-6 py-12 shadow-sm sm:px-12 lg:py-16">
        <div className="max-w-3xl">
          <div className="inline-flex items-center gap-2 rounded-full border border-blue-200 bg-blue-50 px-3 py-1 text-xs font-semibold text-blue-700">
            Book My Packers &bull; Automated Lead Routing Engine
          </div>
          <h1 className="mt-5 text-3xl font-bold tracking-tight text-slate-900 sm:text-5xl">
            Lead Generation &amp; Automatic Distribution System
          </h1>
          <p className="mt-4 text-base leading-relaxed text-slate-600 sm:text-lg">
            Prowider captures customer relocation enquiries, prevents duplicate
            submissions at the database level, and routes every lead to{" "}
            <span className="font-semibold text-slate-900">
              exactly three distinct providers
            </span>{" "}
            with transactional quota safety and real-time dashboard updates.
          </p>

          <div className="mt-8 flex flex-wrap gap-3">
            <Link
              href="/request-service"
              className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-5 py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-blue-700"
            >
              <ClipboardCheck className="h-4 w-4" />
              Request a Service
              <ArrowRight className="h-4 w-4" />
            </Link>
            <Link
              href="/dashboard"
              className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-5 py-3 text-sm font-semibold text-slate-700 transition hover:bg-slate-50"
            >
              <BarChart3 className="h-4 w-4" />
              Open Provider Dashboard
            </Link>
            <Link
              href="/test-tools"
              className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-slate-50 px-5 py-3 text-sm font-semibold text-slate-700 transition hover:bg-slate-100"
            >
              <Wrench className="h-4 w-4" />
              Admin Test Tools
            </Link>
          </div>
        </div>
      </section>

      {/* Distribution Rules */}
      <section className="mt-12">
        <div className="mb-6">
          <h2 className="text-xl font-bold text-slate-900">
            Exact Lead Distribution Rules
          </h2>
          <p className="mt-1 text-sm text-slate-600">
            Mandatory providers are never silently replaced. If a mandatory
            provider is inactive or quota-exhausted, the lead is preserved in
            pending allocation with the exact reason.
          </p>
        </div>

        <div className="grid gap-5 md:grid-cols-3">
          {DISTRIBUTION_CARDS.map((card) => (
            <div
              key={card.code}
              className="flex flex-col rounded-xl border border-slate-200 bg-white p-6 shadow-sm"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="rounded-md bg-slate-900 px-2.5 py-1 text-xs font-semibold text-white">
                  {card.code}
                </span>
                <span className="rounded-full bg-blue-50 px-2.5 py-1 text-[11px] font-semibold text-blue-700">
                  {card.badge}
                </span>
              </div>
              <h3 className="mt-4 text-base font-semibold text-slate-900">
                {card.title}
              </h3>
              <dl className="mt-4 space-y-2.5 border-t border-slate-100 pt-4 text-sm">
                <div>
                  <dt className="text-xs font-medium uppercase tracking-wider text-slate-500">
                    Mandatory
                  </dt>
                  <dd className="mt-0.5 font-semibold text-slate-900">
                    {card.mandatory}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs font-medium uppercase tracking-wider text-slate-500">
                    Optional Pool (Fair Rotation)
                  </dt>
                  <dd className="mt-0.5 font-medium text-slate-700">
                    {card.optional}
                  </dd>
                </div>
              </dl>
            </div>
          ))}
        </div>
      </section>

      {/* Architecture Guarantees */}
      <section className="mt-12">
        <div className="mb-6">
          <h2 className="text-xl font-bold text-slate-900">
            Backend Integrity &amp; Concurrency Guarantees
          </h2>
          <p className="mt-1 text-sm text-slate-600">
            Built with Next.js Route Handlers, Mongoose, Zod validation, and
            MongoDB Atlas multi-document transactions.
          </p>
        </div>

        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
          {GUARANTEES.map((item) => {
            const Icon = item.icon;
            return (
              <div
                key={item.title}
                className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm"
              >
                <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-blue-50 text-blue-600">
                  <Icon className="h-5 w-5" />
                </div>
                <h3 className="mt-4 text-sm font-semibold text-slate-900">
                  {item.title}
                </h3>
                <p className="mt-1.5 text-sm leading-relaxed text-slate-600">
                  {item.description}
                </p>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}
