import { cn } from "@/lib/utils";

const BADGE_CLASS =
  "inline-flex h-4 shrink-0 items-center justify-center rounded-[3px] bg-muted-foreground/25 px-1 text-[0.6rem] leading-none font-bold text-muted-foreground";

// Small marks after a title: explicit lyrics ("E") and made with AI ("AI"),
// as TIDAL reports them. Renders nothing when neither applies.
export function ContentBadges({
  isExplicit,
  isAiGenerated,
  className,
}: {
  isExplicit?: boolean;
  isAiGenerated?: boolean;
  className?: string;
}) {
  if (!isExplicit && !isAiGenerated) return null;
  return (
    <span className={cn("inline-flex items-center gap-1 align-middle", className)}>
      {isExplicit && (
        <span className={BADGE_CLASS} title="Explicit" aria-label="Explicit" data-testid="explicit-badge">
          E
        </span>
      )}
      {isAiGenerated && (
        <span className={BADGE_CLASS} title="Made with AI" aria-label="Made with AI" data-testid="ai-badge">
          AI
        </span>
      )}
    </span>
  );
}
