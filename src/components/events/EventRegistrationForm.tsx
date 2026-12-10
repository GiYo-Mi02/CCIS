import { useEffect, useRef, useState, type FormEvent } from 'react';
import { answerProblems, answersToSend, withAnswer, type EventForm, type FormAnswers } from '../../lib/eventForms';
import { supabase } from '../../lib/supabase';
import type { EventRegistration, Profile } from '../../types/database';
import FormFields, { focusFirstProblem } from '../forms/FormFields';
import { PillButton } from '../home/Decor';
import { Skeleton } from '../common/Skeleton';

type Questions = Pick<EventForm, 'intro' | 'questions'>;

const YEARS = ['', '1st year', '2nd year', '3rd year', '4th year', '5th year'];

/** What went wrong, in words a student can act on. */
function refusal(message: string): string {
  if (message.includes('EVENT_FULL')) return 'Sorry, this event is now full.';
  if (message.includes('EVENT_REGISTRATION_CLOSED')) return 'Registration for this event has closed.';
  if (message.includes('APPROVED_PROFILE_REQUIRED')) return 'Your account must be verified before you can register.';
  if (message.includes('ALREADY_REGISTERED')) return 'You are already registered for this event.';
  return 'You were not registered. Check your connection and try again.';
}

interface EventRegistrationFormProps {
  eventId: string;
  profile: Profile;
  onRegistered: (registration: EventRegistration) => void;
  onOpenAccount: () => void;
}

/** Registers the signed-in student for an event, with the event's own questions when it has any. */
export default function EventRegistrationForm({ eventId, profile, onRegistered, onOpenAccount }: EventRegistrationFormProps) {
  const [form, setForm] = useState<Questions | null | undefined>(undefined);
  const [loadFailed, setLoadFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [answers, setAnswers] = useState<FormAnswers>({});
  const [problems, setProblems] = useState<Record<string, string>>({});
  const [uploads, setUploads] = useState(0);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const formRef = useRef<HTMLFormElement>(null);

  useEffect(() => {
    let cancelled = false;
    setLoadFailed(false);
    void supabase.from('event_forms').select('intro, questions').eq('event_id', eventId).eq('kind', 'registration').eq('is_open', true)
      .maybeSingle<Questions>()
      .then(({ data, error: failure }) => {
        if (cancelled) return;
        if (failure) setLoadFailed(true);
        else setForm(data);
      });
    return () => { cancelled = true; };
  }, [attempt, eventId]);

  if (profile.status !== 'approved') {
    return (
      <div className="space-y-4">
        <p className="text-sm leading-relaxed">Your account must be verified before you can register. The council reviews new accounts in order.</p>
        <PillButton onClick={onOpenAccount}>Go to My Account</PillButton>
      </div>
    );
  }
  if (loadFailed) {
    return (
      <div className="space-y-4">
        <p role="alert" className="text-sm">The registration form could not load.</p>
        <PillButton onClick={() => setAttempt(current => current + 1)}>Try again</PillButton>
      </div>
    );
  }
  if (form === undefined) {
    return <div role="status"><span className="sr-only">Loading the form</span><Skeleton className="h-40 rounded-2xl bg-forest/10" /></div>;
  }

  const questions = form?.questions ?? [];
  const hasRequired = questions.some(question => question.required && !question.archived);

  async function register(event: FormEvent) {
    event.preventDefault();
    if (sending || uploads > 0) return;
    const found = answerProblems(questions, answers);
    setProblems(found);
    setError('');
    if (Object.keys(found).length > 0) {
      focusFirstProblem(questions, found, formRef.current ?? document);
      return;
    }
    setSending(true);
    const { data, error: failure } = await supabase.rpc('register_for_event', {
      p_event_id: eventId,
      p_profile_id: profile.id,
      p_answers: form ? answersToSend(questions, answers) : null,
    });
    setSending(false);
    if (!failure && data) {
      onRegistered(data as EventRegistration);
      return;
    }
    const message = failure?.message ?? '';
    if (message.includes('ANSWER_') && failure?.details && questions.some(question => question.id === failure.details)) {
      const wrong = { [failure.details]: message.includes('ANSWER_REQUIRED') ? 'Answer this question.' : 'Check this answer.' };
      setProblems(wrong);
      focusFirstProblem(questions, wrong, formRef.current ?? document);
    } else if (message.includes('FORM_REQUIRED') || message.includes('ANSWER_')) {
      // The questions were added or changed while this was open.
      setError('The questions for this event have just changed. Check your answers and send again.');
      setAttempt(current => current + 1);
    } else {
      setError(refusal(message));
    }
  }

  const details = [profile.student_number, profile.program, YEARS[profile.year_level ?? 0], profile.section].filter(Boolean).join(', ');
  return (
    <form ref={formRef} id="registration-modal-form" noValidate onSubmit={register} className="space-y-6">
      <div className="rounded-2xl bg-mint px-4 py-3 text-sm">
        <p className="text-ink-soft">Registering as</p>
        <p className="text-base font-bold break-words">{profile.full_name}</p>
        <p className="break-words">{details}</p>
      </div>
      {form?.intro && <p className="text-sm leading-relaxed whitespace-pre-wrap break-words">{form.intro}</p>}
      {questions.length > 0 && (
        <>
          {hasRequired && <p className="text-sm text-ink-soft"><span aria-hidden="true" className="text-rose-700">* </span>Required</p>}
          <FormFields
            questions={questions}
            answers={answers}
            problems={problems}
            eventId={eventId}
            onUploading={busy => setUploads(current => current + (busy ? 1 : -1))}
            onChange={(id, answer) => {
              setAnswers(current => withAnswer(current, id, answer));
              setProblems(({ [id]: _fixed, ...rest }) => rest);
            }}
          />
        </>
      )}
      {error && <p role="alert" className="rounded-2xl border border-rose-300 bg-rose-50 px-4 py-3 text-sm text-rose-900">{error}</p>}
      <button type="submit" disabled={sending || uploads > 0} className="min-h-12 w-full rounded-full bg-sun px-6 text-base font-bold text-forest transition-[background-color,translate] hover:bg-sun-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-forest active:translate-y-px disabled:opacity-60">
        {sending ? 'Registering…' : uploads > 0 ? 'Uploading your file…' : 'Register'}
      </button>
    </form>
  );
}
