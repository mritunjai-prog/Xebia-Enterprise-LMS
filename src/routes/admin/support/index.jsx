import { createFileRoute } from "@tanstack/react-router";
import SupportSettings from "@/admin/pages/Users/SupportSettings";

export const Route = createFileRoute("/admin/support/")({
  component: SupportSettings,
});
