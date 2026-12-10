import { useState, type KeyboardEvent } from 'react';
import { CornerDownLeft, Search } from 'lucide-react';
import { useRolePreview } from '../../context/RolePreviewContext';
import { useAdmin } from '../AdminContext';
import { visibleNav } from '../navigation';
import { ModalShell } from '../ui/Dialog';

/** Jump to a page by name (Ctrl+K). */
export default function PageSearch({ onClose }: { onClose: () => void }) {
  const { setActiveSection } = useAdmin();
  const { effectiveRole, isRolePreviewing } = useRolePreview();
  const [query, setQuery] = useState('');
  const [highlighted, setHighlighted] = useState(0);

  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  const results = visibleNav(effectiveRole, isRolePreviewing).flatMap(group => group.pages)
    .filter(page => words.every(word => `${page.label} ${page.keywords}`.toLowerCase().includes(word)));
  const current = Math.min(highlighted, results.length - 1);

  const open = (index: number) => {
    const page = results[index];
    if (!page) return;
    setActiveSection(page.id);
    onClose();
  };

  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      if (results.length) setHighlighted((current + (event.key === 'ArrowDown' ? 1 : results.length - 1)) % results.length);
    } else if (event.key === 'Enter') {
      event.preventDefault();
      open(current);
    }
  };

  return (
    <ModalShell onClose={onClose} label="Find a page" className="mt-[12vh]! max-w-lg">
      <div className="flex items-center gap-3 border-b border-line px-4">
        <Search size={18} aria-hidden="true" className="shrink-0 text-ink-soft" />
        <input
          // eslint-disable-next-line jsx-a11y/no-autofocus -- the dialog exists only to type here
          autoFocus
          type="text"
          role="combobox"
          aria-label="Find a page"
          aria-expanded="true"
          aria-controls="admin-page-results"
          aria-activedescendant={results[current] ? `admin-page-result-${results[current].id}` : undefined}
          value={query}
          onChange={event => { setQuery(event.target.value); setHighlighted(0); }}
          onKeyDown={onKeyDown}
          placeholder="Find a page, for example: approve students"
          className="min-h-14 w-full border-0! bg-transparent text-base text-ink outline-none placeholder:text-ink-soft/80"
        />
      </div>
      <ul id="admin-page-results" role="listbox" aria-label="Pages" className="max-h-[50vh] overflow-y-auto p-2">
        {results.map((page, index) => {
          const Icon = page.icon;
          return (
            <li key={page.id} id={`admin-page-result-${page.id}`} role="option" aria-selected={index === current}>
              <button
                type="button"
                tabIndex={-1}
                onMouseEnter={() => setHighlighted(index)}
                onClick={() => open(index)}
                className={`flex min-h-11 w-full items-center gap-3 rounded-lg px-3 text-left text-sm font-medium ${index === current ? 'bg-forest text-white' : 'text-ink'}`}
              >
                <Icon size={18} aria-hidden="true" className="shrink-0" />
                <span className="flex-1">{page.label}</span>
                {index === current && <CornerDownLeft size={16} aria-hidden="true" />}
              </button>
            </li>
          );
        })}
        {results.length === 0 && <li className="px-3 py-6 text-center text-sm text-ink-soft">No page matches “{query}”.</li>}
      </ul>
    </ModalShell>
  );
}
