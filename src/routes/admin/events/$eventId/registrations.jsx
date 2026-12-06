import { createFileRoute } from "@tanstack/react-router";
import EventRegistrations from "@/admin/pages/Events/EventRegistrations";

export const Route = createFileRoute("/admin/events/$eventId/registrations")({
  component: EventRegistrations,
});
