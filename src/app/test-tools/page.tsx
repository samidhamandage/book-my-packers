import { isServerAdminAuthenticated } from "@/lib/security";
import { TestToolsClient } from "@/components/TestToolsClient";

export const dynamic = "force-dynamic";

export default async function TestToolsPage() {
  const { authenticated, configured } = await isServerAdminAuthenticated();

  return (
    <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
      <TestToolsClient
        initialAuthenticated={authenticated}
        adminConfigured={configured}
      />
    </div>
  );
}
