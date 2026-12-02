import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useState, useLayoutEffect } from "react";
import { UnifiedLayout } from "@/components/layout/unified-layout";
import { getActiveToken } from "../services/api";

export const Route = createFileRoute("/admin")({
  component: AdminLayout,
});

function AdminLayout() {
  const [authorizedForUi, setAuthorizedForUi] = useState(false);
  const navigate = useNavigate();

  // useLayoutEffect (not useEffect): the gate decision is applied BEFORE the
  // browser paints, so the `return null` first render never becomes a visible
  // white flash after login.
  useLayoutEffect(() => {
    try {
      const token = getActiveToken();
      const user = JSON.parse(localStorage.getItem("session") || "null");
      if (!token || String(user?.role || "").toLowerCase() !== "admin") {
        navigate({ to: "/" });
        return;
      }
      // Forced first-login password change (admin-created Student/Trainer
      // accounts + admin resets): nothing is accessible until it's done.
      // Admin accounts are exempt (backend never sets the flag for them).
      if (localStorage.getItem("lms_mcp") === "1") {
        navigate({ to: "/change-password", replace: true });
        return;
      }
      setAuthorizedForUi(true);
    } catch {
      navigate({ to: "/" });
    }
  }, [navigate]);

  if (!authorizedForUi) return null;
  return <UnifiedLayout portalType="admin" />;
}
