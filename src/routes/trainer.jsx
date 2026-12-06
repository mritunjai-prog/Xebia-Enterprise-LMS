import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { UnifiedLayout } from "@/components/layout/unified-layout";
import { useLMS } from "@/context/LMSContext";
import { useEffect, useState } from "react";

export const Route = createFileRoute("/trainer")({
  component: TrainerLayout,
});

function TrainerLayout() {
  const { currentUser, hydrated } = useLMS();
  const navigate = useNavigate();
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    if (mounted && hydrated && (!currentUser || currentUser.role !== "teacher")) {
      navigate({ to: "/", replace: true });
    }
  }, [mounted, hydrated, currentUser, navigate]);

  if (!mounted || !hydrated || !currentUser || currentUser.role !== "teacher") {
    return null; // Don't render layout while mounting/hydrating or redirecting
  }

  return <UnifiedLayout portalType="trainer" />;
}
