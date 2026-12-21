import { Search, X } from "lucide-react";

// Search box of a track list (see useListFilter).
export function ListFilter({
  value,
  onChange,
  placeholder,
}: {
  value: string;
  onChange: (text: string) => void;
  placeholder: string;
}) {
  return (
    <div className="relative w-full max-w-sm">
      <Search
        className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground"
        aria-hidden
      />
      <input
        type="search"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        onKeyDown={(event) => event.key === "Escape" && onChange("")}
        placeholder={placeholder}
        aria-label="Search in this list"
        data-testid="list-filter"
        className="h-9 w-full rounded-md border border-input bg-background pr-8 pl-8 text-sm outline-none focus-visible:border-ring [&::-webkit-search-cancel-button]:hidden"
      />
      {value.trim() !== "" && (
        <button
          type="button"
          aria-label="Clear search"
          className="absolute top-1/2 right-2 -translate-y-1/2 rounded p-0.5 text-muted-foreground hover:text-foreground"
          onClick={() => onChange("")}
        >
          <X className="size-3.5" aria-hidden />
        </button>
      )}
    </div>
  );
}

export function ListFilterCount({ matches, isComplete }: { matches: number; isComplete: boolean }) {
  return (
    <p className="mb-2 text-xs text-muted-foreground" data-testid="list-filter-count">
      {matches === 1 ? "1 match" : `${matches} matches`}
      {isComplete ? "" : " so far (still loading the list)"}
    </p>
  );
}
