import { useEffect, useRef, useState, type FormEvent } from 'react';
import { MessageCircleHeart, X } from 'lucide-react';
import { answerProblems, answersToSend, withAnswer, type FormAnswers, type FormQuestion } from '../../lib/eventForms';
import { eventDateLabel } from '../../lib/eventTime';
import { supabase } from '../../lib/supabase';
import PublicDialog from '../common/PublicDialog';
import FormFields, { focusFirstProblem } from '../forms/FormFields';
import { IconDisc, PillButton } from '../home/Decor';

interface Evaluation { event_id: string; title: string; event_date: string; intro: string; questions: FormQuestion[] }

/** Events the student attended that are asking how they went. Shows nothing when there are none. */
export default function EventEvaluations({ profileId }: { profileId: string }) {
  const [evaluations, setEvaluations] = useState<Evaluation[]>([]);
  const [open, setOpen] = useState<Evaluation | null>(null);
  const [thanked, setThanked] = useState(false);

  useEffect(() => {
    let cancelled = false;
    void supabase.rpc('list_my_evaluations').then(({ data }) => {
      if (!cancelled && Array.isArray(data)) setEvaluations(data as Evaluation[]);
    });
    return () => { cancelled = true; };
  }, [profileId]);

  const finish = (id: string, answered: boolean) => {
    setEvaluations(current => current.filter(item => item.event_id !== id));
    setOpen(null);
    if (answered) setThanked(true);
  };

  if (evaluations.length === 0 && !thanked) return null;
  return (
    <section aria-label="Event evaluations" className="mt-3 space-y-2 sm:mt-5">
      {thanked && <p role="status" className="rounded-2xl bg-mint px-4 py-3 text-sm font-semibold text-forest">Thank you. Your answers were sent without your name.</p>}
      {evaluations.map(evaluation => (
        <div key={evaluation.event_id} className="flex flex-wrap items-center gap-x-4 gap-y-3 rounded-3xl border border-forest/25 bg-sun-soft px-4 py-3.5 sm:px-5">
          <IconDisc icon={MessageCircleHeart} tone="sun" />
          <div className="min-w-0 flex-1 basis-48">
            <h2 className="text-lg leading-tight font-bold break-words">How was {evaluation.title}?</h2>
            <p className="mt-0.5 text-sm text-ink-soft">You were there on {eventDateLabel(evaluation.event_date)}. Your answers are anonymous.</p>
          </div>
          <PillButton onClick={() => { setThanked(false); setOpen(evaluation); }}>Tell us</PillButton>
        </div>
      ))}
      {open && <EvaluationDialog evaluation={open} onClose={() => setOpen(null)} onDone={answered => finish(open.event_id, answered)} />}
    </section>
  );
}

function EvaluationDialog({ evaluation, onClose, onDone }: { evaluation: Evaluation; onClose: () => void; onDone: (answered: boolean) => void }) {
  const [answers, setAnswers] = useState<FormAnswers>({});
  const [problems, setProblems] = useState<Record<string, string>>({});
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const formRef = useRef<HTMLFormElement>(null);
  const { questions } = evaluation;

  async function send(event: FormEvent) {
    event.preventDefault();
    if (sending) return;
    const found = answerProblems(questions, answers);
    setProblems(found);
    setError('');
    if (Object.keys(found).length > 0) {
      focusFirstProblem(questions, found, formRef.current ?? document);
      return;
    }
    const sent = answersToSend(questions, answers);
    if (Object.keys(sent).length === 0) {
      setError('Answer at least one question first.');
      return;
    }
    setSending(true);
    const { error: failure } = await supabase.rpc('submit_event_evaluation', { p_event_id: evaluation.event_id, p_answers: sent });
    setSending(false);
    if (!failure) onDone(true);
    else if (failure.message.includes('ALREADY_ANSWERED')) onDone(false);
    else setError(/EVALUATION_CLOSED|ATTENDEES_ONLY/.test(failure.message) ? 'This evaluation has closed.' : 'Your answers were not sent. Check your connection and try again.');
  }

  return (
    <PublicDialog titleId="evaluation-title" onClose={onClose} className="max-w-xl">
      <form ref={formRef} noValidate onSubmit={send} className="space-y-6 p-5 sm:p-7">
        <div className="flex items-start justify-between gap-3">
          <h2 id="evaluation-title" className="text-2xl font-bold break-words">How was {evaluation.title}?</h2>
          <button type="button" data-dialog-close onClick={onClose} aria-label="Close" className="grid size-11 shrink-0 place-items-center rounded-full border border-forest/25 hover:bg-paper focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-forest">
            <X size={19} aria-hidden="true" />
          </button>
        </div>
        {evaluation.intro && <p className="text-sm leading-relaxed whitespace-pre-wrap break-words">{evaluation.intro}</p>}
        <p className="text-sm leading-relaxed text-ink-soft">Nobody can see who wrote what. You can answer once.</p>
        <FormFields
          questions={questions}
          answers={answers}
          problems={problems}
          onChange={(id, answer) => {
            setAnswers(current => withAnswer(current, id, answer));
            setProblems(({ [id]: _fixed, ...rest }) => rest);
          }}
        />
        {error && <p role="alert" className="rounded-2xl border border-rose-300 bg-rose-50 px-4 py-3 text-sm text-rose-900">{error}</p>}
        <button type="submit" disabled={sending} className="min-h-12 w-full rounded-full bg-sun px-6 text-base font-bold text-forest transition-[background-color,translate] hover:bg-sun-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-forest active:translate-y-px disabled:opacity-60">
          {sending ? 'Sending…' : 'Send my answers'}
        </button>
      </form>
    </PublicDialog>
  );
}
