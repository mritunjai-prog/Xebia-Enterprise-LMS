import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { UnifiedLayout } from "@/components/layout/unified-layout";
import { useLMS } from "@/context/LMSContext";
import { getActiveToken } from "../services/api";
import { useLayoutEffect, useState } from "react";

export const Route = createFileRoute("/student")({
  component: StudentLayout,
});

function StudentLayout() {
  const { currentUser, hydrated } = useLMS();
  const navigate = useNavigate();
  const [mounted, setMounted] = useState(false);

  // useLayoutEffect (not useEffect): gate decided BEFORE first paint, so the
  // `return null` first render never shows as a white flash after login.
  useLayoutEffect(() => {
    setMounted(true);
  }, []);

  useLayoutEffect(() => {
    if (!mounted) return;
    if (
      !currentUser ||
      currentUser.role !== "student" ||
      !getActiveToken()
    ) {
      navigate({ to: "/", replace: true });
    }
  }, [mounted, hydrated, currentUser, navigate]);

  if (
    !mounted ||
    !currentUser ||
    currentUser.role !== "student" ||
    (typeof window !== "undefined" && !getActiveToken())
  ) {
    return null; // Don't render layout while mounting or redirecting
  }

  return <UnifiedLayout portalType="student" />;
}
