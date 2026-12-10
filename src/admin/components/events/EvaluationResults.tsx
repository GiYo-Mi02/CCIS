import { useCallback, useEffect, useState, type CSSProperties } from 'react';
import { MessageSquareText } from 'lucide-react';
import type { FormAnswer, FormQuestion } from '../../../lib/eventForms';
import { eventDateLabel } from '../../../lib/eventTime';
import { supabase } from '../../../lib/supabase';
import { likertRows, numberResult, optionBars, ratingResult, type Bar } from '../../evaluationStats';
import Button from '../../ui/Button';
import { EmptyNote, LoadError, SkeletonRows } from '../../ui/Feedback';

interface Evaluation { attended: number; answered: number; needed: number; results: Record<string, FormAnswer[]> | null }

const percent = (share: number): string => `${Math.round(share * 100)}%`;
const oneDecimal = (value: number | null): string => (value === null ? '–' : value.toFixed(1));

/** What students said about an event. Nothing shows until enough have answered, so nobody can be picked out. */
export default function EvaluationResults({ eventId, questions }: { eventId: string; questions: FormQuestion[] }) {
  const [evaluation, setEvaluation] = useState<Evaluation | null>(null);
  const [failed, setFailed] = useState(false);

  const load = useCallback(async () => {
    setFailed(false);
    const { data, error } = await supabase.rpc('get_event_evaluation', { p_event_id: eventId });
    if (error || !data) setFailed(true);
    else setEvaluation(data as Evaluation);
  }, [eventId]);
  useEffect(() => { void load(); }, [load]);

  if (failed) return <LoadError onRetry={() => void load()}>The results could not load.</LoadError>;
  if (!evaluation) return <div className="rounded-xl border border-line bg-card"><SkeletonRows rows={4} label="Loading results" /></div>;

  const { attended, answered, needed, results } = evaluation;
  const asked = questions.filter(question => question.type !== 'heading' && (!question.archived || results?.[question.id]));
  return (
    <div className="space-y-4">
      <p className="text-sm text-ink-soft">
        <strong className="text-base text-ink tabular-nums">{answered}</strong> of <strong className="text-base text-ink tabular-nums">{attended}</strong> {attended === 1 ? 'student' : 'students'} who attended answered{attended > 0 && `, ${percent(answered / attended)}`}.
      </p>
      {asked.length === 0 ? (
        <div className="rounded-xl border border-line bg-card">
          <EmptyNote icon={MessageSquareText} title="No evaluation yet">Add its questions in the Evaluation tab.</EmptyNote>
        </div>
      ) : !results ? (
        <div className="rounded-xl border border-line bg-card">
          <EmptyNote icon={MessageSquareText} title={answered === 0 ? 'No answers yet' : `${needed - answered} more to go`}>
            Results appear once {needed} students have answered, so that no one’s answers can be told apart.
          </EmptyNote>
        </div>
      ) : (
        <div className="grid max-w-4xl grid-cols-[minmax(0,1fr)] gap-4">
          {asked.map(question => <Result key={question.id} question={question} answers={results[question.id] ?? []} />)}
        </div>
      )}
    </div>
  );
}

function Result({ question, answers }: { question: FormQuestion; answers: FormAnswer[] }) {
  return (
    <section className="rounded-xl border border-line bg-card p-5">
      <h3 className="break-words text-base font-bold">{question.label}</h3>
      <p className="pb-4 text-sm text-ink-soft">{answers.length} {answers.length === 1 ? 'answer' : 'answers'}</p>
      {answers.length > 0 && <Answers question={question} answers={answers} />}
    </section>
  );
}

function Answers({ question, answers }: { question: FormQuestion; answers: FormAnswer[] }) {
  switch (question.type) {
    case 'rating': {
      const { average, bars } = ratingResult(answers);
      return (
        <div className="grid gap-x-8 gap-y-4 sm:grid-cols-[auto_minmax(0,1fr)] sm:items-center">
          <Headline value={oneDecimal(average)} unit="out of 5" />
          <Bars bars={bars} labelWidth="2rem" />
        </div>
      );
    }
    case 'number': {
      const { average, lowest, highest } = numberResult(answers);
      return <div className="flex flex-wrap gap-8"><Headline value={oneDecimal(average)} unit="average" /><Headline value={String(lowest)} unit="lowest" /><Headline value={String(highest)} unit="highest" /></div>;
    }
    case 'dropdown': case 'choice': case 'checkboxes':
      return <Bars bars={optionBars(question, answers)} labelWidth="minmax(6rem, 14rem)" />;
    case 'likert':
      return <Likert question={question} answers={answers} />;
    default:
      return <Comments texts={answers.map(answer => (question.type === 'date' ? eventDateLabel(String(answer)) : String(answer)))} />;
  }
}

function Headline({ value, unit }: { value: string; unit: string }) {
  return <p className="flex items-baseline gap-2 sm:block"><span className="text-4xl font-bold">{value}</span> <span className="text-sm text-ink-soft sm:block">{unit}</span></p>;
}

function Bars({ bars, labelWidth }: { bars: Bar[]; labelWidth: string }) {
  return (
    <ul className="space-y-2.5">
      {bars.map(bar => (
        <li key={bar.label} title={`${bar.label}: ${bar.count} (${percent(bar.share)})`} className="grid items-center gap-3 text-sm" style={{ gridTemplateColumns: `${labelWidth} minmax(0,1fr) 5.5rem` }}>
          <span className="min-w-0 break-words">{bar.label}</span>
          <span aria-hidden="true" className="h-4"><span className="block h-full rounded-r bg-forest" style={{ width: bar.count === 0 ? 0 : `max(3px, ${bar.share * 100}%)` }} /></span>
          <span className="text-right whitespace-nowrap tabular-nums"><strong>{bar.count}</strong> <span className="text-ink-soft">({percent(bar.share)})</span></span>
        </li>
      ))}
    </ul>
  );
}

/** The scale runs from pale (the first answer) to dark (the last), in one hue. */
function shade(index: number, count: number): CSSProperties {
  const depth = count < 2 ? 100 : Math.round(18 + (index / (count - 1)) * 82);
  return {
    background: `color-mix(in oklab, var(--color-forest) ${depth}%, var(--color-card))`,
    color: depth > 50 ? 'var(--color-card)' : 'var(--color-ink)',
  };
}

function Likert({ question, answers }: { question: FormQuestion; answers: FormAnswer[] }) {
  const rows = likertRows(question, answers);
  const columns = question.columns ?? [];
  return (
    <div className="space-y-5">
      <ul aria-hidden="true" className="flex flex-wrap gap-x-4 gap-y-1.5 text-sm">
        {columns.map((column, index) => (
          <li key={column} className="flex items-center gap-1.5"><span className="size-3 rounded-sm" style={shade(index, columns.length)} />{column}</li>
        ))}
      </ul>
      <ul aria-hidden="true" className="space-y-4">
        {rows.map(row => (
          <li key={row.statement}>
            <div className="flex items-baseline justify-between gap-4 pb-1.5 text-sm">
              <span className="min-w-0 break-words">{row.statement}</span>
              <span className="shrink-0 text-ink-soft tabular-nums"><strong className="text-ink">{oneDecimal(row.average)}</strong> of {columns.length}</span>
            </div>
            <div className="flex h-7 gap-0.5 overflow-hidden rounded">
              {row.bars.map((bar, index) => bar.count > 0 && (
                <span key={bar.label} title={`${bar.label}: ${bar.count} (${percent(bar.share)})`} className="grid min-w-0 place-items-center overflow-hidden text-xs font-semibold tabular-nums" style={{ ...shade(index, columns.length), flexGrow: bar.count, flexBasis: 0 }}>
                  {bar.share >= 0.08 && percent(bar.share)}
                </span>
              ))}
            </div>
          </li>
        ))}
      </ul>
      <details className="text-sm">
        <summary className="min-h-11 w-fit cursor-pointer py-2.5 font-semibold text-forest">Numbers in a table</summary>
        <div className="overflow-x-auto">
          <table className="w-full min-w-max border-collapse text-left">
            <thead>
              <tr className="border-b border-line">
                <th scope="col" className="py-2 pr-4 font-semibold">Statement</th>
                {columns.map(column => <th key={column} scope="col" className="px-3 py-2 text-right font-semibold">{column}</th>)}
                <th scope="col" className="py-2 pl-3 text-right font-semibold">Average</th>
              </tr>
            </thead>
            <tbody>
              {rows.map(row => (
                <tr key={row.statement} className="border-b border-line last:border-0">
                  <th scope="row" className="max-w-xs py-2 pr-4 font-normal">{row.statement}</th>
                  {row.bars.map(bar => <td key={bar.label} className="px-3 py-2 text-right tabular-nums">{bar.count}</td>)}
                  <td className="py-2 pl-3 text-right tabular-nums">{oneDecimal(row.average)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </div>
  );
}

const FIRST_COMMENTS = 10;

function Comments({ texts }: { texts: string[] }) {
  const [all, setAll] = useState(false);
  const shown = all ? texts : texts.slice(0, FIRST_COMMENTS);
  return (
    <div className="space-y-3">
      <ul className="divide-y divide-line border-y border-line">
        {shown.map((text, index) => <li key={index} className="max-w-prose py-2.5 text-sm leading-relaxed break-words whitespace-pre-wrap">{text}</li>)}
      </ul>
      {!all && texts.length > FIRST_COMMENTS && <Button size="sm" onClick={() => setAll(true)}>Show all {texts.length}</Button>}
    </div>
  );
}
