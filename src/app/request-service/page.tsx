import { RequestServiceForm } from "@/components/RequestServiceForm";

export default function RequestServicePage() {
  return (
    <div className="mx-auto max-w-4xl px-4 py-10 sm:px-6 lg:px-8">
      <div className="mb-8">
        <span className="inline-flex items-center rounded-full bg-blue-50 px-3 py-1 text-xs font-semibold text-blue-700">
          Customer Enquiry Portal
        </span>
        <h1 className="mt-3 text-3xl font-bold tracking-tight text-slate-900">
          Request a Shifting Service
        </h1>
        <p className="mt-2 text-sm text-slate-600">
          Submit your requirement below. Prowider saves your enquiry in MongoDB
          and automatically routes it to three eligible providers following the
          mandatory and fair-rotation rules for the selected service.
        </p>
      </div>

      <RequestServiceForm />
    </div>
  );
}
