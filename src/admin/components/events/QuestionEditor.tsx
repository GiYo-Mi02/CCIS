import { useEffect, useRef } from 'react';
import { ArrowDown, ArrowUp, Copy, Trash2, type LucideIcon } from 'lucide-react';
import { changeType, hasOptions, QUESTION_TYPES, questionTypeLabel, type FormKind, type FormQuestion, type QuestionType } from '../../../lib/eventForms';
import { Field, controlClass } from '../../ui/Field';

const lines = (list: string[] | undefined): string => (list ?? []).join('\n');
const numberOrNothing = (value: string): number | undefined => (value === '' ? undefined : Number(value));

interface QuestionEditorProps {
  question: FormQuestion;
  kind: FormKind;
  number: number | null;
  open: boolean;
  first: boolean;
  last: boolean;
  problem?: string;
  onOpen: () => void;
  /** Goes up at each refused save, so an already open question takes the focus again. */
  refusals: number;
  onChange: (question: FormQuestion) => void;
  onMove: (by: -1 | 1) => void;
  onCopy: () => void;
  onRemove: () => void;
}

/** One question in the form builder: a line to open, or its settings when open. */
export default function QuestionEditor({ question, kind, number, open, first, last, problem, refusals, onOpen, onChange, onMove, onCopy, onRemove }: QuestionEditorProps) {
  const card = useRef<HTMLLIElement>(null);
  const isHeading = question.type === 'heading';
  const set = (change: Partial<FormQuestion>) => onChange({ ...question, ...change });

  useEffect(() => {
    if (!open) return;
    card.current?.querySelector<HTMLInputElement>('[data-question-label]')?.focus({ preventScroll: true });
    card.current?.scrollIntoView({ block: 'nearest' });
  }, [open, refusals]);

  return (
    <li ref={card} className={`scroll-mt-20 scroll-mb-20 rounded-xl border bg-card ${problem ? 'border-admin-danger' : open ? 'border-forest' : 'border-line'}`}>
      <div className="flex items-center gap-1 pr-1.5">
        <button type="button" onClick={onOpen} aria-expanded={open} className="flex min-h-13 min-w-0 flex-1 items-center gap-3 rounded-xl py-2 pl-4 text-left focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-forest">
          {number !== null && <span className="w-5 shrink-0 text-sm text-ink-soft tabular-nums">{number}</span>}
          <span className="min-w-0 flex-1">
            <span className={`block truncate text-sm ${isHeading ? 'font-bold' : 'font-semibold'}`}>{question.label || (isHeading ? 'Untitled heading' : 'Untitled question')}</span>
            <span className="block truncate text-xs text-ink-soft">{questionTypeLabel(question.type)}{question.required ? ', required' : ''}</span>
          </span>
        </button>
        <IconButton icon={ArrowUp} label="Move up" onClick={() => onMove(-1)} disabled={first} />
        <IconButton icon={ArrowDown} label="Move down" onClick={() => onMove(1)} disabled={last} />
        <IconButton icon={Copy} label="Duplicate" onClick={onCopy} className="hidden sm:grid" />
        <IconButton icon={Trash2} label="Remove" onClick={onRemove} />
      </div>
      {problem && <p role="alert" className="px-4 pb-2 text-sm font-semibold text-admin-danger">{problem}</p>}

      {open && (
        <div className="space-y-4 border-t border-line p-4">
          <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_14rem]">
            <Field label={isHeading ? 'Heading' : 'Question'}>
              {id => <input id={id} data-question-label maxLength={300} value={question.label} onChange={e => set({ label: e.target.value })} className={controlClass} />}
            </Field>
            <Field label="Type of answer">
              {id => (
                <select id={id} value={question.type} onChange={e => onChange(changeType(question, e.target.value as QuestionType))} className={`${controlClass} cursor-pointer`}>
                  {QUESTION_TYPES.filter(type => kind === 'registration' || type.id !== 'file').map(type => <option key={type.id} value={type.id}>{type.label}</option>)}
                </select>
              )}
            </Field>
          </div>

          {hasOptions(question.type) && (
            <Field label="Options" hint="One on each line. You can paste a list.">
              {id => <textarea id={id} rows={Math.min(10, Math.max(3, (question.options?.length ?? 0) + 1))} value={lines(question.options)} onChange={e => set({ options: e.target.value.split('\n') })} className={`${controlClass} py-2`} />}
            </Field>
          )}
          {question.type === 'likert' && (
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Statements" hint="One on each line.">
                {id => <textarea id={id} rows={Math.min(10, Math.max(5, question.rows?.length ?? 0))} value={lines(question.rows)} onChange={e => set({ rows: e.target.value.split('\n') })} className={`${controlClass} py-2`} />}
              </Field>
              <Field label="Answers for each statement" hint="One on each line, from lowest to highest.">
                {id => <textarea id={id} rows={5} value={lines(question.columns)} onChange={e => set({ columns: e.target.value.split('\n') })} className={`${controlClass} py-2`} />}
              </Field>
            </div>
          )}
          {question.type === 'number' && (
            <div className="flex flex-wrap gap-4">
              <Field label="Lowest allowed (optional)" className="w-44">
                {id => <input id={id} type="number" step="any" value={question.min ?? ''} onChange={e => set({ min: numberOrNothing(e.target.value) })} className={controlClass} />}
              </Field>
              <Field label="Highest allowed (optional)" className="w-44">
                {id => <input id={id} type="number" step="any" value={question.max ?? ''} onChange={e => set({ max: numberOrNothing(e.target.value) })} className={controlClass} />}
              </Field>
            </div>
          )}

          <Field label="Extra instructions (optional)">
            {id => <input id={id} maxLength={500} value={question.help ?? ''} onChange={e => set({ help: e.target.value })} className={controlClass} />}
          </Field>
          {!isHeading && (
            <label className="flex min-h-11 w-fit cursor-pointer items-center gap-2.5 text-sm font-semibold md:min-h-8">
              <input type="checkbox" checked={question.required ?? false} onChange={e => set({ required: e.target.checked })} className="size-4 accent-forest" />
              Required
            </label>
          )}
        </div>
      )}
    </li>
  );
}

function IconButton({ icon: Icon, label, onClick, disabled, className = 'grid' }: { icon: LucideIcon; label: string; onClick: () => void; disabled?: boolean; className?: string }) {
  return (
    <button type="button" onClick={onClick} disabled={disabled} aria-label={label} title={label} className={`${className} size-11 shrink-0 place-items-center rounded-lg text-ink-soft hover:bg-forest/8 hover:text-ink focus-visible:outline-2 focus-visible:outline-forest disabled:opacity-30 md:size-9`}>
      <Icon size={17} aria-hidden="true" />
    </button>
  );
}
