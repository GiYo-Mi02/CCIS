import { useCallback, useEffect, useState } from 'react';
import { ArrowDown, ArrowUp, CircleHelp, Plus, Trash2 } from 'lucide-react';
import { FaqList } from '../../components/FaqSection';
import { supabase } from '../../lib/supabase';
import type { FAQ } from '../../types/database';
import { useAdmin } from '../AdminContext';
import Button from '../ui/Button';
import Dialog, { ConfirmDialog } from '../ui/Dialog';
import { EmptyNote, LoadError, SkeletonRows } from '../ui/Feedback';
import { Field, SearchField, controlClass } from '../ui/Field';
import { actionError } from '../ui/format';
import Tag from '../ui/Tag';

export default function FaqManager() {
  const { showToast } = useAdmin();
  const [faqs, setFaqs] = useState<FAQ[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [search, setSearch] = useState('');
  const [editing, setEditing] = useState<FAQ | 'new' | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = useCallback(async () => {
    setFailed(false);
    const { data, error } = await supabase
      .from('faqs')
      .select('id, question, answer, display_order, is_active, created_at, updated_at')
      .order('display_order')
      .limit(100)
      .returns<FAQ[]>();
    if (error) setFailed(true);
    else setFaqs(data ?? []);
  }, []);
  useEffect(() => { void load(); }, [load]);

  const words = search.trim().toLowerCase();
  const shown = (faqs ?? []).filter(faq => `${faq.question} ${faq.answer}`.toLowerCase().includes(words));
  const live = (faqs ?? []).filter(faq => faq.is_active);

  async function move(faq: FAQ, direction: 'up' | 'down') {
    setBusyId(faq.id);
    const { error } = await supabase.rpc('swap_faq_order', { p_faq_id: faq.id, p_direction: direction });
    if (error) showToast(actionError(error, 'The question was not moved. Try again.'), 'error');
    else await load();
    setBusyId(null);
  }

  async function toggle(faq: FAQ) {
    setBusyId(faq.id);
    const { error } = await supabase.from('faqs').update({ is_active: !faq.is_active, updated_at: new Date().toISOString() }).eq('id', faq.id);
    setBusyId(null);
    if (error) {
      showToast(actionError(error, 'The question was not changed. Try again.'), 'error');
      return;
    }
    setFaqs(current => current?.map(item => (item.id === faq.id ? { ...item, is_active: !faq.is_active } : item)) ?? null);
    showToast(faq.is_active ? 'Hidden from students' : 'Students can see it now');
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <SearchField label="Search questions" placeholder="Search questions" value={search} onChange={setSearch} className="min-w-40 flex-1 sm:max-w-72" />
        <Button variant="primary" className="ml-auto" onClick={() => setEditing('new')}><Plus size={16} aria-hidden="true" />New question</Button>
      </div>

      {failed ? <LoadError onRetry={() => void load()}>The questions could not load.</LoadError> : (
        <div className="grid grid-cols-[minmax(0,1fr)] gap-6 xl:grid-cols-[minmax(0,1.1fr)_minmax(0,0.9fr)] xl:items-start">
          <div className="overflow-hidden rounded-xl border border-line bg-card">
            {!faqs ? <SkeletonRows label="Loading questions" /> : shown.length === 0 ? (
              <EmptyNote icon={CircleHelp} title={words ? 'No questions match' : 'No questions yet'}>
                {!words && 'Add the ones students ask most.'}
              </EmptyNote>
            ) : (
              <ul className="divide-y divide-line">
                {shown.map(faq => {
                  const place = faqs.indexOf(faq);
                  return (
                    <li key={faq.id} className="px-4 py-3 hover:bg-admin-bg">
                      <button type="button" onClick={() => setEditing(faq)} className="block w-full rounded-lg text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-forest">
                        <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                          <span className={`font-bold break-words ${faq.is_active ? '' : 'text-ink-soft'}`}>{faq.question}</span>
                          {!faq.is_active && <Tag>Hidden</Tag>}
                        </span>
                        <span className="line-clamp-2 pt-0.5 text-sm text-ink-soft">{faq.answer}</span>
                      </button>
                      <div className="flex items-center gap-1 pt-1">
                        <IconButton icon={ArrowUp} label={`Move up: ${faq.question}`} onClick={() => void move(faq, 'up')} disabled={busyId !== null || Boolean(words) || place === 0} />
                        <IconButton icon={ArrowDown} label={`Move down: ${faq.question}`} onClick={() => void move(faq, 'down')} disabled={busyId !== null || Boolean(words) || place === faqs.length - 1} />
                        <label className="ml-auto flex min-h-11 cursor-pointer items-center gap-2 px-2 text-sm">
                          <input type="checkbox" checked={faq.is_active} disabled={busyId !== null} onChange={() => void toggle(faq)} className="size-4 accent-forest" />
                          Show to students<span className="sr-only">: {faq.question}</span>
                        </label>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>

          {live.length > 0 && (
            <section aria-label="What students see" className="xl:sticky xl:top-4">
              <h2 className="pb-2 text-sm font-semibold">What students see on the home page</h2>
              <div className="rounded-xl bg-paper p-4"><FaqList faqs={live} /></div>
            </section>
          )}
        </div>
      )}

      {editing && (
        <FaqDialog
          faq={editing === 'new' ? null : editing}
          onClose={() => setEditing(null)}
          onSaved={() => { setEditing(null); void load(); }}
        />
      )}
    </div>
  );
}

function IconButton({ icon: Icon, label, onClick, disabled }: { icon: typeof ArrowUp; label: string; onClick: () => void; disabled: boolean }) {
  return (
    <button type="button" onClick={onClick} disabled={disabled} aria-label={label} title={label.split(':')[0]} className="grid size-11 place-items-center rounded-lg text-ink-soft hover:bg-forest/8 hover:text-ink focus-visible:outline-2 focus-visible:outline-forest disabled:opacity-35 md:size-10">
      <Icon size={17} aria-hidden="true" />
    </button>
  );
}

function FaqDialog({ faq, onClose, onSaved }: { faq: FAQ | null; onClose: () => void; onSaved: () => void }) {
  const { showToast } = useAdmin();
  const [question, setQuestion] = useState(faq?.question ?? '');
  const [answer, setAnswer] = useState(faq?.answer ?? '');
  const [active, setActive] = useState(faq?.is_active ?? true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [asking, setAsking] = useState<'discard' | 'delete' | null>(null);
  const dirty = question !== (faq?.question ?? '') || answer !== (faq?.answer ?? '') || active !== (faq?.is_active ?? true);

  const close = () => {
    if (busy || asking) return;
    if (dirty) setAsking('discard');
    else onClose();
  };

  async function save() {
    if (!question.trim() || !answer.trim()) {
      setError('Write both the question and its answer.');
      return;
    }
    setBusy(true);
    setError('');
    const values = { question: question.trim(), answer: answer.trim(), is_active: active };
    // The database gives a new question the last place.
    const { error: failure } = await (faq
      ? supabase.from('faqs').update({ ...values, updated_at: new Date().toISOString() }).eq('id', faq.id)
      : supabase.from('faqs').insert(values));
    if (failure) {
      setBusy(false);
      setError(actionError(failure, 'The question was not saved. Check your connection and try again.'));
      return;
    }
    showToast(faq ? 'Question saved' : 'Question added');
    onSaved();
  }

  async function remove() {
    if (!faq) return;
    setBusy(true);
    const { error: failure } = await supabase.from('faqs').delete().eq('id', faq.id);
    if (failure) {
      setBusy(false);
      setAsking(null);
      setError(actionError(failure, 'The question was not deleted. Try again.'));
      return;
    }
    showToast('Question deleted');
    onSaved();
  }

  return (
    <>
      <Dialog
        title={faq ? 'Edit question' : 'New question'}
        onClose={close}
        footer={<>
          {faq && <Button variant="dangerQuiet" className="mr-auto" onClick={() => setAsking('delete')} disabled={busy}><Trash2 size={16} aria-hidden="true" />Delete</Button>}
          <Button onClick={close} disabled={busy}>Cancel</Button>
          <Button variant="primary" onClick={() => void save()} loading={busy}>{faq ? 'Save' : 'Add question'}</Button>
        </>}
      >
        <div className="space-y-4">
          <Field label="Question">
            {id => <input id={id} data-autofocus={!faq || undefined} maxLength={300} value={question} onChange={event => setQuestion(event.target.value)} className={controlClass} />}
          </Field>
          <Field label="Answer">
            {id => <textarea id={id} rows={6} maxLength={4000} value={answer} onChange={event => setAnswer(event.target.value)} className={`${controlClass} py-2`} />}
          </Field>
          <label className="flex min-h-11 cursor-pointer items-center gap-2.5 text-sm font-semibold">
            <input type="checkbox" checked={active} onChange={event => setActive(event.target.checked)} className="size-4 accent-forest" />
            Show to students
          </label>
          {error && <p role="alert" className="rounded-lg bg-admin-danger/8 px-3 py-2.5 text-sm text-admin-danger">{error}</p>}
        </div>
      </Dialog>
      {asking === 'discard' && (
        <ConfirmDialog title="Close without saving?" confirmLabel="Discard changes" danger onConfirm={onClose} onClose={() => setAsking(null)}>
          What you changed in this question will be lost.
        </ConfirmDialog>
      )}
      {asking === 'delete' && faq && (
        <ConfirmDialog title="Delete this question?" confirmLabel="Delete" danger busy={busy} onConfirm={() => void remove()} onClose={() => setAsking(null)}>
          “{faq.question}” is removed for good. To keep it for later, turn off Show to students instead.
        </ConfirmDialog>
      )}
    </>
  );
}
