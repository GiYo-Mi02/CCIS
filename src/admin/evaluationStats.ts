import type { FormAnswer, FormQuestion } from '../lib/eventForms';

export interface Bar { label: string; count: number; share: number }

const toBars = (labels: string[], counts: Map<string, number>, total: number): Bar[] =>
  labels.map(label => ({ label, count: counts.get(label) ?? 0, share: total === 0 ? 0 : (counts.get(label) ?? 0) / total }));

function countEach(values: string[]): Map<string, number> {
  const counts = new Map<string, number>();
  for (const value of values) counts.set(value, (counts.get(value) ?? 0) + 1);
  return counts;
}

/** Known labels first, then answers whose option was reworded later. */
const withStrays = (known: string[], counts: Map<string, number>): string[] => [...known, ...[...counts.keys()].filter(label => !known.includes(label))];

const average = (numbers: number[]): number | null => (numbers.length === 0 ? null : numbers.reduce((sum, value) => sum + value, 0) / numbers.length);

/** How many students picked each option. */
export function optionBars(question: FormQuestion, answers: FormAnswer[]): Bar[] {
  const counts = countEach(answers.flatMap(answer => (Array.isArray(answer) ? answer : [String(answer)])));
  return toBars(withStrays(question.options ?? [], counts), counts, answers.length);
}

export function ratingResult(answers: FormAnswer[]): { average: number | null; bars: Bar[] } {
  const numbers = answers.map(Number).filter(Number.isFinite);
  return { average: average(numbers), bars: toBars(['5', '4', '3', '2', '1'], countEach(numbers.map(String)), numbers.length) };
}

export function numberResult(answers: FormAnswer[]): { average: number | null; lowest: number; highest: number } {
  const numbers = answers.map(Number).filter(Number.isFinite);
  return { average: average(numbers), lowest: Math.min(...numbers), highest: Math.max(...numbers) };
}

/** Each statement of a Likert question: how many gave each answer, and the average place on the scale. */
export function likertRows(question: FormQuestion, answers: FormAnswer[]): { statement: string; average: number | null; total: number; bars: Bar[] }[] {
  const columns = question.columns ?? [];
  return (question.rows ?? []).map(statement => {
    const given = answers
      .map(answer => (typeof answer === 'object' && !Array.isArray(answer) ? answer[statement] : undefined))
      .filter((column): column is string => column !== undefined && columns.includes(column));
    return {
      statement,
      average: average(given.map(column => columns.indexOf(column) + 1)),
      total: given.length,
      bars: toBars(columns, countEach(given), given.length),
    };
  });
}
