/**
 * The questions of an event: asked when a student registers, or after the event as an evaluation.
 * The database checks the same rules again (internal.check_form_questions, internal.clean_form_answers).
 */
export type QuestionType =
  | 'short' | 'paragraph' | 'number' | 'dropdown' | 'choice' | 'checkboxes' | 'likert' | 'rating' | 'date' | 'file' | 'heading';

export type FormKind = 'registration' | 'evaluation';

export interface FormQuestion {
  /** Permanent: answers point at it, so rewording a question keeps its answers. */
  id: string;
  type: QuestionType;
  label: string;
  help?: string;
  required?: boolean;
  /** dropdown, choice, checkboxes */
  options?: string[];
  /** likert: the statements and the scale */
  rows?: string[];
  columns?: string[];
  /** number */
  min?: number;
  max?: number;
  /** Hidden from students because it already has answers. */
  archived?: boolean;
}

export type FormAnswer = string | number | string[] | Record<string, string>;
export type FormAnswers = Record<string, FormAnswer>;

export interface EventForm { event_id: string; kind: FormKind; is_open: boolean; intro: string; questions: FormQuestion[] }

export const QUESTION_TYPES: { id: QuestionType; label: string }[] = [
  { id: 'short', label: 'Short answer' },
  { id: 'paragraph', label: 'Paragraph' },
  { id: 'number', label: 'Number' },
  { id: 'choice', label: 'Choose one' },
  { id: 'checkboxes', label: 'Choose several' },
  { id: 'dropdown', label: 'Dropdown' },
  { id: 'likert', label: 'Agreement scale (Likert)' },
  { id: 'rating', label: 'Rating, 1 to 5' },
  { id: 'date', label: 'Date' },
  { id: 'file', label: 'PDF or image upload' },
  { id: 'heading', label: 'Section heading' },
];

export const questionTypeLabel = (type: QuestionType): string => QUESTION_TYPES.find(item => item.id === type)?.label ?? type;
export const hasOptions = (type: QuestionType): boolean => type === 'dropdown' || type === 'choice' || type === 'checkboxes';

export const AGREEMENT_SCALE = ['Strongly disagree', 'Disagree', 'Neutral', 'Agree', 'Strongly agree'];

const newId = (): string => `q-${crypto.randomUUID().slice(0, 13)}`;

export function newQuestion(type: QuestionType, label = ''): FormQuestion {
  return {
    id: newId(),
    type,
    label,
    ...(hasOptions(type) ? { options: ['Option 1', 'Option 2'] } : {}),
    ...(type === 'likert' ? { rows: ['Statement 1'], columns: [...AGREEMENT_SCALE] } : {}),
  };
}

export const copyQuestion = (question: FormQuestion): FormQuestion => ({ ...structuredClone(question), id: newId() });

/** The questions a student sees. */
export const shownQuestions = (questions: FormQuestion[]): FormQuestion[] => questions.filter(question => !question.archived);

const isEmpty = (answer: FormAnswer | undefined): boolean =>
  answer === undefined
  || (typeof answer === 'string' && answer.trim() === '')
  || (typeof answer === 'object' && Object.keys(answer).length === 0);

/** The answers with one changed, or taken out when it is undefined. */
export function withAnswer(answers: FormAnswers, id: string, answer: FormAnswer | undefined): FormAnswers {
  const next = { ...answers };
  if (answer === undefined) delete next[id];
  else next[id] = answer;
  return next;
}

/** What is missing or wrong, by question. Empty when the form can be sent. */
export function answerProblems(questions: FormQuestion[], answers: FormAnswers): Record<string, string> {
  const problems: Record<string, string> = {};
  for (const question of shownQuestions(questions)) {
    if (question.type === 'heading') continue;
    const answer = answers[question.id];
    if (isEmpty(answer)) {
      if (question.required) problems[question.id] = question.type === 'file' ? 'Attach a file.' : 'Answer this question.';
      continue;
    }
    if (question.type === 'likert' && question.required && Object.keys(answer).length < (question.rows?.length ?? 0)) {
      problems[question.id] = 'Answer every line.';
    }
    if (question.type === 'number') {
      const { min, max } = question;
      const value = Number(answer);
      if (!Number.isFinite(value)) problems[question.id] = 'Enter a number.';
      else if ((min !== undefined && value < min) || (max !== undefined && value > max)) {
        problems[question.id] = min !== undefined && max !== undefined ? `Enter a number from ${min} to ${max}.`
          : min !== undefined ? `Enter ${min} or more.` : `Enter ${max} or less.`;
      }
    }
  }
  return problems;
}

/** Only what was answered, in the shape the database expects. */
export function answersToSend(questions: FormQuestion[], answers: FormAnswers): FormAnswers {
  const sent: FormAnswers = {};
  for (const question of shownQuestions(questions)) {
    const answer = answers[question.id];
    if (question.type === 'heading' || isEmpty(answer)) continue;
    sent[question.id] = typeof answer === 'string' ? answer.trim() : answer;
  }
  return sent;
}

const repeats = (list: string[]): boolean => new Set(list).size !== list.length;

const cleanList = (list: string[]): string[] => list.map(item => item.trim()).filter(Boolean);

/** Questions as they are saved: no stray spaces, empty lines or leftovers from another type. */
export function cleanQuestions(questions: FormQuestion[]): FormQuestion[] {
  return questions.map(question => ({
    id: question.id,
    type: question.type,
    label: question.label.trim(),
    ...(question.help?.trim() ? { help: question.help.trim() } : {}),
    ...(question.required && question.type !== 'heading' ? { required: true } : {}),
    ...(hasOptions(question.type) ? { options: cleanList(question.options ?? []) } : {}),
    ...(question.type === 'likert' ? { rows: cleanList(question.rows ?? []), columns: cleanList(question.columns ?? []) } : {}),
    ...(question.type === 'number' && question.min !== undefined ? { min: question.min } : {}),
    ...(question.type === 'number' && question.max !== undefined ? { max: question.max } : {}),
    ...(question.archived ? { archived: true } : {}),
  }));
}

/** The same question as another type, keeping what both have. */
export const changeType = (question: FormQuestion, type: QuestionType): FormQuestion => ({ ...newQuestion(type), ...question, type });

/**
 * A question that already has answers cannot be deleted or change type. This keeps the original,
 * hidden from students, and lets the new version take its place.
 */
export function keepAnswered(saved: FormQuestion[], edited: FormQuestion[]): FormQuestion[] {
  const kept: FormQuestion[] = [];
  const questions = edited.map(question => {
    const before = saved.find(item => item.id === question.id);
    if (!before || before.type === question.type || before.type === 'heading') return question;
    kept.push({ ...before, archived: true });
    return { ...question, id: newId() };
  });
  for (const before of saved) {
    if (before.type !== 'heading' && !edited.some(question => question.id === before.id)) kept.push({ ...before, archived: true });
  }
  return [...questions, ...kept];
}

/** A ready-made evaluation to start from. */
export function standardEvaluation(): FormQuestion[] {
  return [
    { ...newQuestion('rating', 'How would you rate this event overall?'), required: true },
    {
      ...newQuestion('likert', 'How much do you agree?'),
      rows: ['The event was well organized.', 'The topic was useful to me.', 'The speakers or hosts were clear.', 'The venue and schedule suited me.'],
      required: true,
    },
    newQuestion('paragraph', 'What did you like most?'),
    newQuestion('paragraph', 'What should we improve next time?'),
  ];
}

/** What keeps a form from being saved, by question. */
export function formProblems(questions: FormQuestion[]): Record<string, string> {
  const problems: Record<string, string> = {};
  const listProblem = (list: string[] | undefined, what: string, min: number, max: number): string =>
    !list || list.length < min ? `Add at least ${min} ${what}${min === 1 ? '' : 's'}.`
      : list.length > max ? `Use ${max} ${what}s at most.`
        : list.some(item => item.length > 200) ? `One ${what} is too long. Keep each under 200 characters.`
          : repeats(list) ? `Two of the ${what}s are the same.` : '';

  for (const question of questions) {
    const problem = !question.label.trim() ? (question.type === 'heading' ? 'Write the heading.' : 'Write the question.')
      : hasOptions(question.type) ? listProblem(question.options, 'option', 1, 40)
        : question.type === 'likert' ? listProblem(question.rows, 'statement', 1, 20) || listProblem(question.columns, 'answer', 2, 7)
          : question.type === 'number' && question.min !== undefined && question.max !== undefined && question.min > question.max ? 'The lowest number is above the highest.'
            : '';
    if (problem) problems[question.id] = problem;
  }
  return problems;
}

/** An answer in words, for the registrant list and the spreadsheet. */
export function answerText(question: FormQuestion, answer: FormAnswer | undefined): string {
  if (answer === undefined || answer === null) return '';
  if (question.type === 'file') return 'File attached';
  if (Array.isArray(answer)) return answer.join(', ');
  if (typeof answer === 'object') {
    const lines = question.rows?.filter(row => row in answer) ?? Object.keys(answer);
    return lines.map(row => `${row}: ${answer[row]}`).join('; ');
  }
  return String(answer);
}
