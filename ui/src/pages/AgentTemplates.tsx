import { useEffect } from "react";
import { useBreadcrumbs } from "../context/BreadcrumbContext";
import { TemplateGallery } from "../components/TemplateGallery";

export function AgentTemplates() {
  const { setBreadcrumbs } = useBreadcrumbs();

  useEffect(() => {
    setBreadcrumbs([
      { label: "Agents", href: "/agents" },
      { label: "Templates" },
    ]);
  }, [setBreadcrumbs]);

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <TemplateGallery />
    </div>
  );
}
