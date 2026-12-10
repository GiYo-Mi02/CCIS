interface TabsProps<T extends string> {
  label: string;
  value: T;
  onChange: (value: T) => void;
  tabs: { id: T; label: string; count?: number | null; attention?: boolean }[];
}

/** Views of one page. A gold count means something there is waiting. */
export default function Tabs<T extends string>({ label, value, onChange, tabs }: TabsProps<T>) {
  return (
    <div role="group" aria-label={label} className="flex gap-1 overflow-x-auto border-b border-line">
      {tabs.map(tab => {
        const active = tab.id === value;
        const count = tab.count ?? 0;
        return (
          <button
            key={tab.id}
            type="button"
            aria-pressed={active}
            onClick={() => onChange(tab.id)}
            className={`-mb-px flex min-h-11 shrink-0 items-center gap-2 border-b-2 px-3 text-sm whitespace-nowrap transition-colors focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-forest ${active ? 'border-forest font-bold text-ink' : 'border-transparent font-medium text-ink-soft hover:text-ink'}`}
          >
            {tab.label}
            {tab.count != null && (count > 0 || !tab.attention) && (
              <span className={`min-w-6 rounded-full px-1.5 py-0.5 text-center text-xs font-bold tabular-nums ${tab.attention ? 'bg-sun text-ink' : 'bg-forest/8 text-ink-soft'}`}>{count}</span>
            )}
          </button>
        );
      })}
    </div>
  );
}
