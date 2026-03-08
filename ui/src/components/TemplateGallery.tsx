import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@/lib/router";
import { agentTemplatesApi, type AgentTemplate } from "../api/agentTemplates";
import { queryKeys } from "../lib/queryKeys";
import { useCompany } from "../context/CompanyContext";
import { Button } from "@/components/ui/button";
import { cn, agentUrl } from "../lib/utils";
import {
  Search,
  Bot,
  Code,
  BarChart3,
  FileText,
  BookOpen,
  TestTube2,
  Monitor,
  DollarSign,
  Layers,
} from "lucide-react";

const CATEGORY_OPTIONS = [
  { value: "", label: "All" },
  { value: "support", label: "Support" },
  { value: "engineering", label: "Engineering" },
  { value: "analytics", label: "Analytics" },
  { value: "content", label: "Content" },
  { value: "research", label: "Research" },
  { value: "operations", label: "Operations" },
  { value: "sales", label: "Sales" },
] as const;

const CATEGORY_ICONS: Record<string, React.ComponentType<{ className?: string }>> = {
  support: Bot,
  engineering: Code,
  analytics: BarChart3,
  content: FileText,
  research: BookOpen,
  operations: Monitor,
  sales: DollarSign,
};

function getCategoryIcon(category: string) {
  return CATEGORY_ICONS[category] ?? Layers;
}

function formatBudget(cents: number): string {
  return `$${(cents / 100).toFixed(0)}/mo`;
}

interface TemplateCardProps {
  template: AgentTemplate;
  onUse: (template: AgentTemplate) => void;
  isPending: boolean;
  pendingId: string | null;
}

function TemplateCard({ template, onUse, isPending, pendingId }: TemplateCardProps) {
  const IconComponent = getCategoryIcon(template.category);
  const isThisPending = isPending && pendingId === template.id;

  return (
    <div className="rounded-lg border border-border bg-card p-4 flex flex-col gap-3 hover:border-primary/30 transition-colors">
      <div className="flex items-start gap-3">
        <div className="rounded-md bg-muted p-2 shrink-0">
          <IconComponent className="h-5 w-5 text-muted-foreground" />
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <h3 className="text-sm font-semibold truncate">{template.name}</h3>
            {template.isBuiltin && (
              <span className="text-[10px] font-medium uppercase tracking-wider text-muted-foreground bg-muted px-1.5 py-0.5 rounded">
                built-in
              </span>
            )}
          </div>
          <p className="text-xs text-muted-foreground mt-1 line-clamp-2">
            {template.description}
          </p>
        </div>
      </div>

      <div className="flex items-center gap-2 flex-wrap text-[11px] text-muted-foreground">
        <span className="bg-muted px-1.5 py-0.5 rounded capitalize">
          {template.category}
        </span>
        <span className="bg-muted px-1.5 py-0.5 rounded">
          {template.configJson.suggestedAdapter.replace(/_/g, " ")}
        </span>
        <span className="bg-muted px-1.5 py-0.5 rounded">
          {formatBudget(template.configJson.recommendedBudgetCents)}
        </span>
      </div>

      {template.configJson.requiredEnvVars.length > 0 && (
        <div className="text-[11px] text-muted-foreground">
          <span className="font-medium">Requires:</span>{" "}
          {template.configJson.requiredEnvVars.join(", ")}
        </div>
      )}

      <div className="mt-auto pt-1">
        <Button
          size="sm"
          className="w-full"
          disabled={isPending}
          onClick={() => onUse(template)}
        >
          {isThisPending ? "Creating..." : "Use Template"}
        </Button>
      </div>
    </div>
  );
}

export function TemplateGallery() {
  const { selectedCompanyId } = useCompany();
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState("");
  const [pendingId, setPendingId] = useState<string | null>(null);

  const { data: templates, isLoading } = useQuery({
    queryKey: queryKeys.agentTemplates.list(category, search),
    queryFn: () =>
      agentTemplatesApi.list({
        category: category || undefined,
        search: search || undefined,
      }),
  });

  const createFromTemplate = useMutation({
    mutationFn: (template: AgentTemplate) => {
      if (!selectedCompanyId) {
        return Promise.reject(new Error("No company selected"));
      }
      return agentTemplatesApi.createFromTemplate(template.id, {
        companyId: selectedCompanyId,
      });
    },
    onSuccess: (result) => {
      queryClient.invalidateQueries({ queryKey: ["agents"] });
      const agent = result.agent as { id: string; name: string; urlKey?: string };
      navigate(agentUrl(agent));
    },
    onSettled: () => {
      setPendingId(null);
    },
  });

  function handleUseTemplate(template: AgentTemplate) {
    setPendingId(template.id);
    createFromTemplate.mutate(template);
  }

  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-lg font-semibold">Agent Templates</h2>
        <p className="text-sm text-muted-foreground mt-1">
          Pre-built agent configurations to get started quickly.
        </p>
      </div>

      {/* Search and filter bar */}
      <div className="flex items-center gap-3 flex-wrap">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <input
            className="w-full rounded-md border border-input bg-background px-8 py-2 text-sm placeholder:text-muted-foreground focus:outline-none focus:ring-1 focus:ring-ring"
            placeholder="Search templates..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>

        <div className="flex items-center gap-1">
          {CATEGORY_OPTIONS.map((opt) => (
            <button
              key={opt.value}
              className={cn(
                "px-2.5 py-1.5 text-xs rounded-md transition-colors",
                category === opt.value
                  ? "bg-primary text-primary-foreground"
                  : "bg-muted text-muted-foreground hover:bg-accent",
              )}
              onClick={() => setCategory(opt.value)}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>

      {/* Error state */}
      {createFromTemplate.isError && (
        <div className="rounded-md border border-destructive/30 bg-destructive/5 px-4 py-3 text-sm text-destructive">
          {createFromTemplate.error instanceof Error
            ? createFromTemplate.error.message
            : "Failed to create agent from template"}
        </div>
      )}

      {/* Loading state */}
      {isLoading && (
        <div className="text-sm text-muted-foreground py-8 text-center">
          Loading templates...
        </div>
      )}

      {/* Template grid */}
      {templates && templates.length > 0 && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
          {templates.map((template) => (
            <TemplateCard
              key={template.id}
              template={template}
              onUse={handleUseTemplate}
              isPending={createFromTemplate.isPending}
              pendingId={pendingId}
            />
          ))}
        </div>
      )}

      {/* Empty state */}
      {templates && templates.length === 0 && (
        <div className="text-sm text-muted-foreground py-8 text-center">
          No templates found.{" "}
          {(search || category) && (
            <button
              className="text-primary underline"
              onClick={() => {
                setSearch("");
                setCategory("");
              }}
            >
              Clear filters
            </button>
          )}
        </div>
      )}
    </div>
  );
}
