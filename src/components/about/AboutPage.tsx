import React, { useEffect, useRef, useState } from 'react';
import type { Committee, Officer } from '../../types';
import { supabase } from '../../lib/supabase';
import { InfoHubSkeleton } from '../common/Skeleton';
import AboutHeader from './AboutHeader';
import CollegeSection from './CollegeSection';
import CommitteesPanel from './CommitteesPanel';
import OfficerDirectory from './OfficerDirectory';
import OrgSection from './OrgSection';
import UmakSection from './UmakSection';
import { ACADEMIC_YEARS, STUDENT_ORGS, type AboutSubTab } from './orgs';

interface OfficerRow {
  id: string;
  name: string;
  position: string;
  photo_url: string | null;
  email: string;
  display_order: number;
  quote: string | null;
  term: string | null;
  organization: string | null;
  committees: { name: string; slug: string } | null;
}

interface CommitteeRow {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  responsibilities: string[] | null;
  head_name: string | null;
  committee_subteams: { id: string; name: string; description: string | null; display_order: number | null }[];
  committee_members: { id: string; full_name: string; role: string; subteam_id: string | null; display_order: number }[];
}

const fetchOrgData = () => Promise.all([
  supabase
    .from('officers')
    .select('id, name, position, photo_url, email, display_order, quote, term, organization, committees(name, slug)')
    // Resigned officers stay on record; only the DevCom Head's account can still read them.
    .eq('is_active', true)
    .order('display_order')
    .returns<OfficerRow[]>(),
  supabase
    .from('committees')
    .select('id, name, slug, description, responsibilities, display_order, head_name, committee_subteams(id, name, description, display_order), committee_members(id, full_name, role, subteam_id, display_order)')
    .order('display_order')
    .returns<CommitteeRow[]>(),
]);

export interface AboutPageProps {
  activeSubTab?: AboutSubTab;
  onSubTabChange?: (tab: AboutSubTab) => void;
}

/**
 * The About tab: the university, the college and the student organizations, in the homepage's
 * Campus Playground look. Organization data is fetched only when the organizations open.
 */
export default function AboutPage({ activeSubTab, onSubTabChange }: AboutPageProps) {
  // Controlled by App (the navbar and footer follow the sub-tab), or on its own.
  const [internalSubTab, setInternalSubTab] = useState<AboutSubTab>('umak');
  const activeInfoTab = activeSubTab ?? internalSubTab;
  const selectTab = (tab: AboutSubTab) => (onSubTabChange ? onSubTabChange(tab) : setInternalSubTab(tab));

  const [selectedOrgId, setSelectedOrgId] = useState<string>('council');
  const [selectedTerm, setSelectedTerm] = useState<string>(ACADEMIC_YEARS[0]);
  const [officers, setOfficers] = useState<Officer[]>([]);
  const [committees, setCommittees] = useState<Committee[]>([]);
  const [loading, setLoading] = useState(false);
  // The request itself is kept, not a "loaded" flag: an effect that is cleaned up and run again
  // (React Strict Mode, or leaving the tab mid-load) then picks up the same response.
  const orgRequestRef = useRef<ReturnType<typeof fetchOrgData> | null>(null);

  useEffect(() => {
    if (activeInfoTab !== 'org') return;
    let cancelled = false;
    if (!orgRequestRef.current) {
      setLoading(true);
      orgRequestRef.current = fetchOrgData();
    }
    void orgRequestRef.current.then(([offRes, commRes]) => {
      if (cancelled) return;
      // A failed request is dropped so that reopening the tab tries again.
      if (offRes.error || commRes.error) orgRequestRef.current = null;

      if (commRes.data && commRes.data.length > 0) {
        setCommittees(commRes.data.map(c => ({
          id: c.id,
          name: c.name,
          slug: c.slug,
          description: c.description || '',
          head: c.head_name || '',
          responsibilities: c.responsibilities || [],
          teams: [...c.committee_subteams]
            .sort((a, b) => (a.display_order ?? 0) - (b.display_order ?? 0))
            .map(team => ({ id: team.id, name: team.name, description: team.description || '' })),
          members: [...c.committee_members]
            .sort((a, b) => a.display_order - b.display_order || a.full_name.localeCompare(b.full_name))
            .map(member => ({ id: member.id, name: member.full_name, role: member.role, teamId: member.subteam_id })),
        })));
      }
      if (offRes.data) {
        setOfficers(offRes.data.map(o => ({
          id: o.id,
          name: o.name,
          position: o.position,
          committee: o.committees?.name || 'Executive Board',
          photoUrl: o.photo_url || '',
          email: o.email,
          order: o.display_order,
          quote: o.quote || '',
          term: o.term || ACADEMIC_YEARS[0],
          organization: o.organization || 'Student Council',
        })));
      }
      setLoading(false);
    }).catch(error => {
      if (!cancelled) {
        orgRequestRef.current = null;
        console.error('Failed to load organization data:', error);
        setLoading(false);
      }
    });
    return () => { cancelled = true; };
  }, [activeInfoTab]);

  const selectedOrg = STUDENT_ORGS.find(org => org.id === selectedOrgId) || STUDENT_ORGS[0];

  if (activeInfoTab === 'org' && loading) {
    return <InfoHubSkeleton />;
  }

  return (
    <div
      id="info-hub-section"
      data-theme={activeInfoTab === 'umak' ? 'umak' : undefined}
      className="min-h-screen bg-paper font-sans"
    >
      <AboutHeader
        activeTab={activeInfoTab}
        selectedOrg={selectedOrg}
        onSelectTab={selectTab}
        onSelectOrg={orgId => {
          setSelectedOrgId(orgId);
          selectTab('org');
        }}
      />

      {activeInfoTab === 'umak' && <UmakSection />}
      {activeInfoTab === 'college' && <CollegeSection />}
      {activeInfoTab === 'org' && (
        <>
          <OrgSection org={selectedOrg} />
          <OfficerDirectory
            officers={officers}
            selectedOrg={selectedOrg}
            onSelectOrg={setSelectedOrgId}
            selectedTerm={selectedTerm}
            onSelectTerm={setSelectedTerm}
          />
          {selectedOrg.id === 'council' && committees.length > 0 && (
            <CommitteesPanel committees={committees} officers={officers} />
          )}
        </>
      )}
    </div>
  );
}
