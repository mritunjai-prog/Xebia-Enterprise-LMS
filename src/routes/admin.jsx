import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useState, useLayoutEffect } from "react";
import { UnifiedLayout } from "@/components/layout/unified-layout";
import { getActiveSession, getActiveToken } from "../services/api";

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
      const user = getActiveSession();
      if (!token || String(user?.role || "").toLowerCase() !== "admin") {
        navigate({ to: "/" });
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
