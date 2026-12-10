import { useState } from 'react';
import CommitteePhotosPanel from '../components/CommitteePhotosPanel';
import SeasonalThemePanel from '../components/SeasonalThemePanel';
import TeamRoles from '../components/TeamRoles';
import ThemePanel from '../components/ThemePanel';
import Tabs from '../ui/Tabs';

type Tab = 'roles' | 'theme' | 'season' | 'photos';

export default function SettingsRoles() {
  const [tab, setTab] = useState<Tab>('roles');
  return (
    <div className="space-y-5">
      <Tabs<Tab>
        label="Settings"
        value={tab}
        onChange={setTab}
        tabs={[
          { id: 'roles', label: 'Team roles' },
          { id: 'theme', label: 'Website colors' },
          { id: 'season', label: 'Season' },
          { id: 'photos', label: 'Committee photos' },
        ]}
      />
      {tab === 'roles' && <TeamRoles />}
      {tab === 'theme' && <ThemePanel />}
      {tab === 'season' && <SeasonalThemePanel />}
      {tab === 'photos' && <CommitteePhotosPanel />}
    </div>
  );
}
