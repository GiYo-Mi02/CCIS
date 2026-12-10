import React, { useEffect, useMemo, useState } from 'react';
import { ArrowLeft } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { committeePhotoUrl, fetchCommitteePhotosEnabled } from '../lib/committeePhotos';
import { ChartConnector, ChartTier, type ChartPerson } from '../components/about/OrgChart';
import { committeeHeads, tierCommittee, type HeadSource } from '../lib/committeeTiers';

interface MemberRow { id: string; full_name: string; role: string; subteam_id: string | null; display_order: number; photo_key: string | null }
interface TeamRow { id: string; name: string; display_order: number | null }
interface OfficerRow { id: string; name: string; position: string; photo_url: string | null; term: string | null; organization: string | null; committees: { name: string } | null }
interface CommitteeRow {
  id: string; name: string; slug: string; head_name: string | null; display_order: number;
  committee_subteams: TeamRow[]; committee_members: MemberRow[];
}

const sortMembers = (members: MemberRow[]) => [...members].sort((a, b) => a.display_order - b.display_order || a.full_name.localeCompare(b.full_name));

/** Everyone on each committee, one committee at a time. Reached from the About page or /committees. */
export default function CommitteesPage({ onNavigate }: { onNavigate: (tab: string) => void }) {
  const [committees, setCommittees] = useState<CommitteeRow[] | null>(null);
  const [officers, setOfficers] = useState<HeadSource[]>([]);
  const [photos, setPhotos] = useState(true);
  const [failed, setFailed] = useState(false);
  const [activeId, setActiveId] = useState('');

  useEffect(() => {
    let cancelled = false;
    void Promise.all([
      supabase.from('committees')
        .select('id, name, slug, head_name, display_order, committee_subteams(id, name, display_order), committee_members(id, full_name, role, subteam_id, display_order, photo_key))')
        .order('display_order'),
      // Heads are officers (an executive can head a committee), found by name; the public can read only active ones.
      supabase.from('officers').select('id, name, position, photo_url, term, organization, committees(name)').eq('is_active', true),
      fetchCommitteePhotosEnabled(),
    ]).then(([result, officerResult, enabled]) => {
      if (cancelled) return;
      if (result.error) { setFailed(true); return; }
      const rows = (result.data ?? []) as unknown as CommitteeRow[];
      setCommittees(rows);
      setOfficers(((officerResult.data ?? []) as unknown as OfficerRow[]).map(officer => ({ name: officer.name, position: officer.position, photoUrl: officer.photo_url, term: officer.term, organization: officer.organization, committee: officer.committees?.name ?? null })));
      setPhotos(enabled);
      // /committees?c=developers opens that committee; otherwise the first one with people in it.
      const wanted = new URLSearchParams(window.location.search).get('c');
      setActiveId(rows.find(row => row.slug === wanted)?.id ?? rows.find(row => row.committee_members.length > 0)?.id ?? rows[0]?.id ?? '');
    });
    return () => { cancelled = true; };
  }, []);

  const choose = (committee: CommitteeRow) => {
    setActiveId(committee.id);
    // Keep the address shareable without adding a history entry for every tab.
    window.history.replaceState(null, '', `/committees?c=${committee.slug}`);
  };

  const active = useMemo(() => committees?.find(row => row.id === activeId) ?? null, [committees, activeId]);
  // The head (an officer, so the photo comes from the officer record), then the co-heads, then the members by team.
  const chart = useMemo(() => {
    if (!active) return null;
    const photoOf = (key: string | null) => (photos && key ? committeePhotoUrl(key) : null);
    const asPerson = (member: MemberRow): ChartPerson => ({ id: member.id, name: member.full_name, role: member.role.toLowerCase() === 'member' ? undefined : member.role, photoUrl: photoOf(member.photo_key) });
    const head: ChartPerson[] = committeeHeads({ slug: active.slug, name: active.name, head: active.head_name }, officers).map((person, index) => ({
      id: `head-${index}`, name: person.name, role: person.role, photoUrl: photos ? person.photoUrl : null,
    }));
    const teams = [...active.committee_subteams].sort((a, b) => (a.display_order ?? 0) - (b.display_order ?? 0));
    const { coHeads, others } = tierCommittee(sortMembers(active.committee_members));
    return {
      head,
      coHeads: coHeads.map(asPerson),
      groups: [
        { id: 'none', name: '', people: others.filter(member => !teams.some(team => team.id === member.subteam_id)).map(asPerson) },
        ...teams.map(team => ({ id: team.id, name: team.name, people: others.filter(member => member.subteam_id === team.id).map(asPerson) })),
      ].filter(group => group.people.length > 0),
    };
  }, [active, officers, photos]);

  return (
    <div className="bg-paper">
      <section className="px-4 py-12 sm:px-6 sm:py-16 lg:px-8">
        <div className="mx-auto max-w-7xl">
          <button type="button" onClick={() => onNavigate('home')}
            className="mb-6 inline-flex min-h-11 items-center gap-2 text-sm font-bold text-forest underline-offset-4 hover:underline">
            <ArrowLeft size={16} aria-hidden="true" /> Back to the portal
          </button>
          <h1 className="font-display text-[2rem] font-bold leading-tight text-ink sm:text-[2.625rem]">Meet the committees</h1>
          <p className="mt-3 max-w-3xl text-[0.9375rem] leading-relaxed text-ink-soft sm:text-base">
            The students who run the Student Council&apos;s working committees. Pick a committee to see who is in it.
          </p>

          {failed && <p role="alert" className="mt-10 rounded-2xl bg-card p-6 text-ink-soft ring-1 ring-line">The committees could not be loaded. Refresh the page to try again.</p>}
          {!failed && !committees && <p className="mt-10 text-ink-soft" role="status">Loading the committees…</p>}
          {committees && committees.length === 0 && <p className="mt-10 text-ink-soft">No committees are listed yet.</p>}

          {committees && committees.length > 0 && (
            <>
              <div role="tablist" aria-label="Committees" className="mt-8 flex flex-wrap gap-2">
                {committees.map(committee => {
                  const selected = committee.id === activeId;
                  return (
                    <button key={committee.id} role="tab" type="button" id={`committee-tab-${committee.id}`} aria-selected={selected}
                      aria-controls="committee-panel" onClick={() => choose(committee)}
                      className={`min-h-11 rounded-full px-5 text-sm font-bold transition-[background-color,color,transform] duration-200 ease-out active:scale-[0.98] ${
                        selected ? 'bg-forest text-paper shadow-soft' : 'bg-card text-ink ring-1 ring-line hover:-translate-y-0.5'
                      }`}>
                      {committee.name}
                      <span className={`ml-2 font-semibold ${selected ? 'text-paper/75' : 'text-ink-soft'}`}>{committee.committee_members.length}</span>
                    </button>
                  );
                })}
              </div>

              {active && (
                <div id="committee-panel" role="tabpanel" aria-labelledby={`committee-tab-${active.id}`} className="mt-8">
                  <h2 className="font-display text-[1.5rem] font-bold text-ink">{active.name}</h2>
                  {chart && chart.head.length + chart.coHeads.length + chart.groups.length === 0 && <p className="mt-6 text-ink-soft">The members of this committee have not been added yet.</p>}
                  {chart && (
                    <div className="mt-8">
                      <ChartTier label={chart.head.length > 1 ? 'Committee Heads' : 'Committee Head'} people={chart.head} size="xl" />
                      {chart.head.length > 0 && chart.coHeads.length > 0 && <ChartConnector />}
                      <ChartTier label="Co-Head" people={chart.coHeads} size="lg" />
                      {(chart.head.length > 0 || chart.coHeads.length > 0) && chart.groups.length > 0 && <ChartConnector />}
                      {chart.groups.map((group, position) => (
                        <div key={group.id} className={position > 0 ? 'mt-10' : ''}>
                          <ChartTier label={group.name || 'Members'} people={group.people} size="md" />
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </>
          )}
        </div>
      </section>
    </div>
  );
}
