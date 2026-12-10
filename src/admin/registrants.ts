import { answerText, type FormAnswers, type FormQuestion } from '../lib/eventForms';
import type { TagTone } from './ui/Tag';

export type RegistrantState = 'going' | 'attended' | 'walk_in' | 'cancelled';
export type RegistrantSort = 'newest' | 'name' | 'section';

export interface Registrant {
  id: string;
  status: 'confirmed' | 'pending' | 'attended' | 'cancelled';
  registered_at: string;
  attended_at: string | null;
  attendance_origin: 'registered' | 'walk_in' | null;
  full_name: string | null;
  student_number: string | null;
  email: string;
  program: string | null;
  year_level: number | null;
  section: string | null;
  avatar_url: string | null;
  answers: FormAnswers | null;
}

export interface RegistrantList { rows: Registrant[]; total: number; counts: Record<RegistrantState, number> }

/** Names of the files students attached, by file id. */
export type FileNames = ReadonlyMap<string, string>;

export interface RegistrantQuery { search: string; state: RegistrantState | ''; sort: RegistrantSort }

export const registrantName = (registrant: Registrant): string => registrant.full_name?.trim() || registrant.email;

export const isWalkIn = (registrant: Registrant): boolean => registrant.attendance_origin === 'walk_in';

export function registrantTag(registrant: Registrant): { tone: TagTone; label: string } {
  if (registrant.status === 'cancelled') return { tone: 'danger', label: 'Cancelled' };
  if (registrant.status === 'attended') return { tone: 'good', label: isWalkIn(registrant) ? 'Walk-in' : 'Attended' };
  return { tone: 'neutral', label: 'Registered' };
}

/** An answer in words, with the name of the file where one was attached. */
export function registrantAnswer(question: FormQuestion, registrant: Registrant, files: FileNames): string {
  const answer = registrant.answers?.[question.id];
  if (question.type === 'file' && typeof answer === 'string') return files.get(answer) ?? 'File attached';
  return answerText(question, answer);
}

/** One cell of a spreadsheet. Text that a spreadsheet would run as a formula is kept as text. */
export function csvCell(value: string | number | null | undefined): string {
  const text = String(value ?? '');
  const safe = /^[\s]*[=+\-@]|^[\t\r]/.test(text) ? `'${text}` : text;
  return /[",\r\n]/.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe;
}

const when = (value: string | null): string =>
  value ? new Date(value).toLocaleString('en-PH', { timeZone: 'Asia/Manila', dateStyle: 'medium', timeStyle: 'short' }) : '';

/** Everyone on the list with their answers, as a spreadsheet file. */
export function registrantsCsv(rows: Registrant[], questions: FormQuestion[], files: FileNames): string {
  const header = ['Name', 'Student number', 'Email', 'Program', 'Year', 'Section', 'Status', 'Registered', 'Attended', ...questions.map(question => question.label)];
  const body = rows.map(row => [
    row.full_name, row.student_number, row.email, row.program, row.year_level, row.section, registrantTag(row).label,
    when(row.registered_at), when(row.attended_at), ...questions.map(question => registrantAnswer(question, row, files)),
  ]);
  return [header, ...body].map(line => line.map(csvCell).join(',')).join('\r\n');
}
