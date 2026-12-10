import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { Eye, Plus } from 'lucide-react';
import FormFields from '../../../components/forms/FormFields';
import {
  cleanQuestions, copyQuestion, formProblems, keepAnswered, newQuestion, QUESTION_TYPES, shownQuestions, standardEvaluation, withAnswer,
  type EventForm, type FormAnswers, type FormKind, type FormQuestion, type QuestionType,
} from '../../../lib/eventForms';
import { supabase } from '../../../lib/supabase';
import { useAdmin } from '../../AdminContext';
import Button from '../../ui/Button';
import Dialog from '../../ui/Dialog';
import { Field, controlClass } from '../../ui/Field';
import { actionError } from '../../ui/format';
import QuestionEditor from './QuestionEditor';

const WORDS = {
  registration: {
    open: 'Students answer these questions when they register',
    openHint: 'While this is off, they register with one tap.',
    intro: 'Instructions at the top (optional)',
  },
  evaluation: {
    open: 'Open the evaluation to students who attended',
    openHint: 'It appears in their account once the event day comes. Answers are anonymous, one per student.',
    intro: 'Message at the top (optional)',
  },
} as const;

interface Draft { is_open: boolean; intro: string; questions: FormQuestion[] }

const sameDraft = (a: Draft, b: Draft): boolean => JSON.stringify(a) === JSON.stringify(b);

function storedDraft(key: string): Draft | null {
  try {
    return JSON.parse(sessionStorage.getItem(key) ?? 'null') as Draft | null;
  } catch {
    return null;
  }
}

interface FormBuilderProps {
  eventId: string;
  kind: FormKind;
  saved: EventForm | null;
  /** Something to know about this form, above it. */
  note?: ReactNode;
  onSaved: (form: EventForm) => void;
}

/** Builds the questions of an event: add, order, word, try them, save. */
export default function FormBuilder({ eventId, kind, saved, note, onSaved }: FormBuilderProps) {
  const { showToast } = useAdmin();
  const words = WORDS[kind];
  const published = useMemo<Draft>(() => ({ is_open: saved?.is_open ?? false, intro: saved?.intro ?? '', questions: saved?.questions ?? [] }), [saved]);
  // Unsaved work survives a visit to another page or a refresh, until it is saved or discarded.
  const draftKey = `ccis-form-draft:${eventId}:${kind}`;
  const [draft, setDraft] = useState<Draft>(() => storedDraft(draftKey) ?? published);
  const [openId, setOpenId] = useState<string | null>(null);
  const [refusals, setRefusals] = useState(0);
  const [problems, setProblems] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const [previewing, setPreviewing] = useState(false);

  const dirty = !sameDraft(draft, published);
  const shown = shownQuestions(draft.questions);
  const hidden = draft.questions.filter(question => question.archived);

  useEffect(() => {
    try {
      if (dirty) sessionStorage.setItem(draftKey, JSON.stringify(draft));
      else sessionStorage.removeItem(draftKey);
    } catch {
      // Private browsing or a full store: the draft lives only on this page.
    }
  }, [dirty, draft, draftKey]);

  const setQuestions = (change: (questions: FormQuestion[]) => FormQuestion[]) => {
    setDraft(current => ({ ...current, questions: change(current.questions) }));
    setProblems({});
  };
  const add = (type: QuestionType) => {
    const question = newQuestion(type);
    setQuestions(questions => [...questions, question]);
    setOpenId(question.id);
  };
  const copy = (question: FormQuestion) => {
    const twin = copyQuestion(question);
    setQuestions(questions => questions.flatMap(item => (item.id === question.id ? [item, twin] : [item])));
    setOpenId(twin.id);
  };
  const move = (question: FormQuestion, by: -1 | 1) => setQuestions(questions => {
    // Hidden questions stay at the end, so moving steps only over what students see.
    const visible = shownQuestions(questions);
    const from = visible.findIndex(item => item.id === question.id);
    const to = from + by;
    if (to < 0 || to >= visible.length) return questions;
    [visible[from], visible[to]] = [visible[to], visible[from]];
    return [...visible, ...questions.filter(item => item.archived)];
  });
  const showAgain = (question: FormQuestion) => setQuestions(questions => [
    ...shownQuestions(questions),
    { ...question, archived: false },
    ...questions.filter(item => item.archived && item.id !== question.id),
  ]);

  async function save() {
    const questions = cleanQuestions(draft.questions);
    const found = formProblems(questions);
    const firstProblem = questions.find(question => found[question.id]);
    setProblems(found);
    if (firstProblem) {
      setOpenId(firstProblem.id);
      setRefusals(count => count + 1);
      showToast('A question needs fixing before you can save.', 'error');
      return;
    }
    if (draft.is_open && !shownQuestions(questions).some(question => question.type !== 'heading')) {
      showToast('Add a question first, or turn the form off.', 'error');
      return;
    }

    setSaving(true);
    const intro = draft.intro.trim();
    const send = (list: FormQuestion[]) => supabase.rpc('save_event_form', {
      p_event_id: eventId, p_kind: kind, p_questions: list, p_is_open: draft.is_open, p_intro: intro,
    });
    let sent = questions;
    let { error } = await send(sent);
    const answered = error?.message === 'QUESTION_HAS_ANSWERS';
    if (answered) {
      sent = keepAnswered(published.questions, questions);
      ({ error } = await send(sent));
    }
    setSaving(false);
    if (error) {
      showToast(actionError(error, 'The form was not saved. Check your connection and try again.'), 'error');
      return;
    }
    setDraft({ is_open: draft.is_open, intro, questions: sent });
    onSaved({ event_id: eventId, kind, is_open: draft.is_open, intro, questions: sent });
    showToast(answered ? 'Form saved. Questions students already answered are hidden, not deleted.' : 'Form saved');
  }

  const preview = <Preview intro={draft.intro} questions={cleanQuestions(shown)} />;

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-5 xl:grid-cols-[minmax(0,1fr)_26rem]">
      <div className="space-y-4">
        {note}
        <div className="space-y-4 rounded-xl border border-line bg-card p-4">
          <label className="flex cursor-pointer items-start gap-3 text-sm">
            <input type="checkbox" checked={draft.is_open} onChange={e => setDraft({ ...draft, is_open: e.target.checked })} className="mt-0.5 size-4 shrink-0 accent-forest" />
            <span><strong className="font-semibold">{words.open}</strong><br /><span className="text-ink-soft">{words.openHint}</span></span>
          </label>
          <Field label={words.intro}>
            {id => <textarea id={id} rows={2} maxLength={2000} value={draft.intro} onChange={e => setDraft({ ...draft, intro: e.target.value })} className={`${controlClass} py-2`} />}
          </Field>
        </div>

        {shown.length > 0 && (
          <ol aria-label="Questions" className="space-y-2">
            {shown.map((question, index) => (
              <QuestionEditor
                key={question.id}
                question={question}
                kind={kind}
                number={question.type === 'heading' ? null : shown.slice(0, index + 1).filter(item => item.type !== 'heading').length}
                open={openId === question.id}
                first={index === 0}
                last={index === shown.length - 1}
                problem={problems[question.id]}
                refusals={refusals}
                onOpen={() => setOpenId(openId === question.id ? null : question.id)}
                onChange={edited => setQuestions(questions => questions.map(item => (item.id === edited.id ? edited : item)))}
                onMove={by => move(question, by)}
                onCopy={() => copy(question)}
                onRemove={() => setQuestions(questions => questions.filter(item => item.id !== question.id))}
              />
            ))}
          </ol>
        )}

        <div className="rounded-xl border border-dashed border-forest/30 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-bold">Add a question</h3>
            {kind === 'evaluation' && shown.length === 0 && <Button size="sm" variant="primary" onClick={() => setQuestions(questions => [...standardEvaluation(), ...questions])}>Use the standard evaluation</Button>}
          </div>
          <div className="mt-3 flex flex-wrap gap-2">
            {QUESTION_TYPES.filter(type => kind === 'registration' || type.id !== 'file').map(type => (
              <Button key={type.id} size="sm" onClick={() => add(type.id)} disabled={draft.questions.length >= 60}><Plus size={14} aria-hidden="true" />{type.label}</Button>
            ))}
          </div>
        </div>

        {hidden.length > 0 && (
          <details className="rounded-xl border border-line bg-card px-4 py-3 text-sm">
            <summary className="cursor-pointer font-semibold">Hidden questions ({hidden.length})</summary>
            <p className="mt-2 text-ink-soft">Students no longer see these, but their answers are kept.</p>
            <ul className="mt-2 divide-y divide-line">
              {hidden.map(question => (
                <li key={question.id} className="flex items-center justify-between gap-3 py-2">
                  <span className="min-w-0 break-words">{question.label}</span>
                  <Button size="sm" onClick={() => showAgain(question)}>Show again</Button>
                </li>
              ))}
            </ul>
          </details>
        )}

        <div className="sticky bottom-0 z-10 flex flex-wrap items-center gap-2 border-t border-line bg-admin-bg py-3">
          <p role="status" className="mr-auto text-sm text-ink-soft">{dirty ? 'You have unsaved changes.' : ''}</p>
          <Button className="xl:hidden" onClick={() => setPreviewing(true)}><Eye size={16} aria-hidden="true" />Preview</Button>
          {dirty && <Button variant="ghost" onClick={() => { setDraft(published); setProblems({}); }} disabled={saving}>Discard</Button>}
          <Button variant="primary" onClick={() => void save()} loading={saving} disabled={!dirty}>Save form</Button>
        </div>
      </div>

      <aside aria-label="Preview" className="sticky top-20 hidden max-h-[calc(100dvh-6rem)] overflow-y-auto overscroll-contain rounded-xl border border-line bg-paper p-5 xl:block">
        {preview}
      </aside>
      {previewing && <Dialog title="Preview" onClose={() => setPreviewing(false)}>{preview}</Dialog>}
    </div>
  );
}

/** The form as students see it. It can be tried, but nothing is sent. */
function Preview({ intro, questions }: { intro: string; questions: FormQuestion[] }) {
  const [answers, setAnswers] = useState<FormAnswers>({});
  return (
    <div className="space-y-5">
      <h3 className="text-sm font-semibold text-ink-soft">What students see</h3>
      {intro.trim() && <p className="whitespace-pre-wrap break-words text-sm">{intro.trim()}</p>}
      {questions.length === 0
        ? <p className="text-sm text-ink-soft">Your questions will appear here.</p>
        : (
          <FormFields
            questions={questions.map(question => ({ ...question, label: question.label || 'Untitled question' }))}
            answers={answers}
            onChange={(id, answer) => setAnswers(current => withAnswer(current, id, answer))}
          />
        )}
    </div>
  );
}
