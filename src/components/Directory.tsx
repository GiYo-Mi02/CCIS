import React from 'react';
import { CalendarDays, Clapperboard, FileText, Images, Megaphone, type LucideIcon } from 'lucide-react';
import { Sign } from './ui/Sign';

interface DirectoryProps {
  onNavigate: (tab: string) => void;
}

// Labels and descriptions are the site's existing copy (navigation labels and each page's own subline).
const DESTINATIONS: Array<{ id: string; label: string; note?: string; icon: LucideIcon }> = [
  { id: 'announcements', label: 'Announcements', note: 'Official Bulletin', icon: Megaphone },
  { id: 'registration', label: 'Our Events', note: 'Secure entry slots and claim official printable seat-tickets', icon: CalendarDays },
  { id: 'gallery', label: 'Gallery', note: 'Take a visual tour through recent hackathons, seminars, student achievements, and college activities.', icon: Images },
  { id: 'transparency', label: 'Bukas Kaban', note: 'Every report the council publishes, in one place.', icon: FileText },
  { id: 'patch', label: 'Patch', note: 'Patch Series', icon: Clapperboard },
];

/** The building directory: one sign per destination, stacked on a phone, in columns from tablet up. */
export default function Directory({ onNavigate }: DirectoryProps) {
  return (
    <nav aria-label="Site sections" className="bg-enamel-deep pb-10 pt-1 sm:pb-14" id="directory">
      <ul className="mx-auto grid max-w-7xl grid-cols-1 gap-3 px-4 sm:px-6 md:grid-cols-2 lg:px-8 xl:grid-cols-3">
        {DESTINATIONS.map(item => (
          <li key={item.id}>
            <Sign
              id={`directory-sign-${item.id}`}
              icon={item.icon}
              label={item.label}
              note={item.note}
              onClick={() => onNavigate(item.id)}
            />
          </li>
        ))}
      </ul>
    </nav>
  );
}
