import { useId, useState, type ReactNode } from 'react';
import { FileText, Paperclip, X } from 'lucide-react';
import { discardFormFile, FORM_FILE_ACCEPT, uploadFormFile, type FormFile } from '../../lib/eventFormFiles';
import { shownQuestions, type FormAnswer, type FormAnswers, type FormQuestion } from '../../lib/eventForms';

interface FormFieldsProps {
  questions: FormQuestion[];
  answers: FormAnswers;
  onChange: (questionId: string, answer: FormAnswer | undefined) => void;
  /** What to fix, by question. */
  problems?: Record<string, string>;
  /** Files go to this event. Left out in the preview, where nothing can be uploaded. */
  eventId?: string;
  /** Called while a file is on its way, so the form is not sent without it. */
  onUploading?: (uploading: boolean) => void;
}

const inputClass = 'min-h-11 w-full rounded-xl border border-forest/30 bg-card px-3 text-base text-ink hover:border-forest/55 focus-visible:border-forest focus-visible:outline-2 focus-visible:outline-forest aria-invalid:border-rose-700 sm:text-sm';
const optionClass = 'flex min-h-11 cursor-pointer items-center gap-2.5 rounded-xl border border-forest/20 bg-card px-3 py-2 text-sm hover:bg-mint/60 has-checked:border-forest has-checked:bg-mint has-focus-visible:outline-2 has-focus-visible:outline-forest';
const pillClass = 'grid min-h-11 cursor-pointer place-items-center rounded-xl border border-forest/20 bg-card px-2 py-1.5 text-center text-sm leading-tight hover:bg-mint/60 has-checked:border-forest has-checked:bg-forest has-checked:font-bold has-checked:text-paper has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-forest';

/** The questions of an event form, as a student sees them. */
export default function FormFields({ questions, answers, onChange, problems = {}, eventId, onUploading }: FormFieldsProps) {
  return (
    <div className="space-y-6 text-left text-ink">
      {shownQuestions(questions).map(question => (
        <Question
          key={question.id}
          question={question}
          answer={answers[question.id]}
          problem={problems[question.id]}
          onChange={answer => onChange(question.id, answer)}
          eventId={eventId}
          onUploading={onUploading}
        />
      ))}
    </div>
  );
}

/** Takes the reader to the first question that needs fixing. */
export function focusFirstProblem(questions: FormQuestion[], problems: Record<string, string>, root: ParentNode = document) {
  const first = shownQuestions(questions).find(question => problems[question.id]);
  const block = first && root.querySelector<HTMLElement>(`[data-question="${first.id}"]`);
  if (!block) return;
  block.scrollIntoView({ block: 'center' });
  block.querySelector<HTMLElement>('input, select, textarea, button')?.focus({ preventScroll: true });
}

interface QuestionProps {
  question: FormQuestion;
  answer: FormAnswer | undefined;
  problem?: string;
  onChange: (answer: FormAnswer | undefined) => void;
  eventId?: string;
  onUploading?: (uploading: boolean) => void;
}

function Question({ question, answer, problem, onChange, eventId, onUploading }: QuestionProps) {
  const id = useId();
  if (question.type === 'heading') {
    return (
      <div className="border-t border-forest/20 pt-5 first:border-0 first:pt-0">
        <h4 className="break-words text-lg font-bold">{question.label}</h4>
        {question.help && <p className="mt-1 whitespace-pre-wrap break-words text-sm text-ink-soft">{question.help}</p>}
      </div>
    );
  }

  const described = [question.help && `${id}-help`, problem && `${id}-problem`].filter(Boolean).join(' ') || undefined;
  const title = (
    <>
      <span className="break-words">{question.label}</span>
      {question.required && <span aria-hidden="true" className="text-rose-700"> *</span>}
      {question.required && <span className="sr-only"> (required)</span>}
    </>
  );
  const notes = question.help && <p id={`${id}-help`} className="-mt-0.5 mb-2 whitespace-pre-wrap break-words text-sm text-ink-soft">{question.help}</p>;
  const error = problem && <p id={`${id}-problem`} role="alert" className="mt-1.5 text-sm font-semibold text-rose-800">{problem}</p>;

  // One control: a label. Several controls: a group with a legend.
  const single = (control: ReactNode) => (
    <div data-question={question.id}>
      <label htmlFor={id} className="mb-1.5 block text-sm font-bold">{title}</label>
      {notes}
      {control}
      {error}
    </div>
  );
  const group = (controls: ReactNode) => (
    <fieldset data-question={question.id} aria-describedby={described} className="min-w-0">
      <legend className="mb-1.5 text-sm font-bold">{title}</legend>
      {notes}
      {controls}
      {error}
    </fieldset>
  );
  const common = { id, 'aria-describedby': described, 'aria-invalid': problem ? true : undefined, 'aria-required': question.required || undefined };
  const text = typeof answer === 'string' ? answer : '';
  const setText = (value: string) => onChange(value === '' ? undefined : value);

  switch (question.type) {
    case 'short':
      return single(<input {...common} type="text" value={text} maxLength={300} onChange={event => setText(event.target.value)} className={inputClass} />);
    case 'paragraph':
      return single(<textarea {...common} value={text} maxLength={4000} rows={4} onChange={event => setText(event.target.value)} className={`${inputClass} py-2.5`} />);
    case 'date':
      return single(<input {...common} type="date" value={text} onChange={event => setText(event.target.value)} className={`${inputClass} max-w-56`} />);
    case 'number':
      return single(
        <input {...common} type="number" step="any" inputMode="decimal" min={question.min} max={question.max} value={typeof answer === 'number' ? answer : ''} onChange={event => onChange(event.target.value === '' ? undefined : Number(event.target.value))} className={`${inputClass} max-w-56`} />,
      );
    case 'dropdown':
      return single(
        <select {...common} value={text} onChange={event => setText(event.target.value)} className={`${inputClass} cursor-pointer`}>
          <option value="">Choose…</option>
          {question.options?.map(option => <option key={option} value={option}>{option}</option>)}
        </select>,
      );
    case 'choice':
      return group(
        <div className="grid grid-cols-[minmax(0,1fr)] gap-2">
          {question.options?.map(option => (
            <label key={option} className={optionClass}>
              <input type="radio" name={id} checked={answer === option} onChange={() => onChange(option)} className="size-4 shrink-0 accent-forest" />
              <span className="min-w-0 break-words">{option}</span>
            </label>
          ))}
          <ClearAnswer show={!question.required && answer !== undefined} onClear={() => onChange(undefined)} />
        </div>,
      );
    case 'checkboxes': {
      const chosen = Array.isArray(answer) ? answer : [];
      const toggle = (option: string, on: boolean) => {
        // In the order of the question, however they were ticked.
        const next = question.options?.filter(item => item === option ? on : chosen.includes(item)) ?? [];
        onChange(next.length > 0 ? next : undefined);
      };
      return group(
        <div className="grid grid-cols-[minmax(0,1fr)] gap-2">
          {question.options?.map(option => (
            <label key={option} className={optionClass}>
              <input type="checkbox" checked={chosen.includes(option)} onChange={event => toggle(option, event.target.checked)} className="size-4 shrink-0 accent-forest" />
              <span className="min-w-0 break-words">{option}</span>
            </label>
          ))}
        </div>,
      );
    }
    case 'rating':
      return group(
        <div className="max-w-sm">
          <div className="grid grid-cols-5 gap-1.5">
            {[1, 2, 3, 4, 5].map(score => (
              <label key={score} className={pillClass}>
                <input type="radio" name={id} checked={answer === score} onChange={() => onChange(score)} className="sr-only" />
                {score}
              </label>
            ))}
          </div>
          <div aria-hidden="true" className="mt-1 flex justify-between text-xs text-ink-soft"><span>Poor</span><span>Excellent</span></div>
          <ClearAnswer show={!question.required && answer !== undefined} onClear={() => onChange(undefined)} />
        </div>,
      );
    case 'likert': {
      const given = answer && typeof answer === 'object' && !Array.isArray(answer) ? answer : {};
      return group(
        <div className="space-y-4">
          {question.rows?.map((row, index) => (
            <fieldset key={row} className="min-w-0">
              <legend className="mb-1.5 break-words text-sm">{row}</legend>
              <div className="grid grid-cols-[repeat(auto-fit,minmax(5.75rem,1fr))] gap-1.5">
                {question.columns?.map(column => (
                  <label key={column} className={pillClass}>
                    <input type="radio" name={`${id}-${index}`} checked={given[row] === column} onChange={() => onChange({ ...given, [row]: column })} className="sr-only" />
                    <span className="min-w-0 max-w-full break-words text-xs">{column}</span>
                  </label>
                ))}
              </div>
            </fieldset>
          ))}
          <ClearAnswer show={!question.required && answer !== undefined} onClear={() => onChange(undefined)} />
        </div>,
      );
    }
    case 'file':
      return group(
        <FileField questionId={question.id} uploaded={text} describedBy={described} eventId={eventId} onChange={onChange} onUploading={onUploading} />,
      );
  }
}

function ClearAnswer({ show, onClear }: { show: boolean; onClear: () => void }) {
  if (!show) return null;
  return <button type="button" onClick={onClear} className="min-h-11 justify-self-start text-sm font-bold text-forest underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-forest">Clear answer</button>;
}

function FileField({ questionId, uploaded, describedBy, eventId, onChange, onUploading }: {
  questionId: string;
  /** Id of the file already sent. */
  uploaded: string;
  describedBy?: string;
  eventId?: string;
  onChange: (answer: FormAnswer | undefined) => void;
  onUploading?: (uploading: boolean) => void;
}) {
  const [file, setFile] = useState<FormFile | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function choose(chosen: File | undefined) {
    if (!chosen || !eventId) return;
    setBusy(true);
    setError('');
    onUploading?.(true);
    try {
      const saved = await uploadFormFile(eventId, questionId, chosen);
      setFile(saved);
      onChange(saved.id);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'The file was not uploaded. Try again.');
    } finally {
      setBusy(false);
      onUploading?.(false);
    }
  }

  function remove() {
    void discardFormFile(uploaded);
    setFile(null);
    onChange(undefined);
  }

  if (uploaded) {
    return (
      <div className="flex min-h-11 items-center gap-2.5 rounded-xl border border-forest bg-mint pl-3 text-sm">
        <FileText size={18} aria-hidden="true" className="shrink-0 text-forest" />
        <span className="min-w-0 flex-1 truncate font-semibold">{file?.id === uploaded ? file.name : 'File attached'}</span>
        <button type="button" onClick={remove} aria-label="Remove file" className="grid size-11 shrink-0 place-items-center rounded-xl text-ink-soft hover:text-ink focus-visible:outline-2 focus-visible:outline-forest"><X size={18} aria-hidden="true" /></button>
      </div>
    );
  }
  return (
    <div>
      <label className={`inline-flex min-h-11 items-center gap-2 rounded-xl border border-forest/30 bg-card px-4 text-sm font-bold text-forest has-focus-visible:outline-2 has-focus-visible:outline-forest ${busy || !eventId ? 'opacity-70' : 'cursor-pointer hover:bg-mint/60'}`}>
        <Paperclip size={16} aria-hidden="true" />
        <span aria-live="polite">{busy ? 'Uploading…' : 'Choose a file'}</span>
        <input type="file" accept={FORM_FILE_ACCEPT} disabled={busy || !eventId} aria-describedby={describedBy} onChange={event => { void choose(event.target.files?.[0]); event.target.value = ''; }} className="sr-only" />
      </label>
      <p className="mt-1.5 text-sm text-ink-soft">PDF, JPG, PNG or WebP, 4 MB at most.</p>
      {error && <p role="alert" className="mt-1.5 text-sm font-semibold text-rose-800">{error}</p>}
    </div>
  );
}
