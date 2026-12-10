import { useState, type ReactNode } from 'react';
import { Download } from 'lucide-react';
import { downloadFormFile } from '../../../lib/eventFormFiles';
import type { FormQuestion } from '../../../lib/eventForms';
import { isWalkIn, registrantAnswer, registrantName, registrantTag, type FileNames, type Registrant } from '../../registrants';
import { useAdmin } from '../../AdminContext';
import Avatar from '../../ui/Avatar';
import Button from '../../ui/Button';
import Dialog from '../../ui/Dialog';
import { classLabel, fullTime } from '../../ui/format';
import Tag from '../../ui/Tag';

interface RegistrantDrawerProps {
  registrant: Registrant;
  questions: FormQuestion[];
  files: FileNames;
  busy: boolean;
  onStatus: (status: 'confirmed' | 'attended' | 'cancelled') => void;
  onClose: () => void;
}

/** One student at one event: who they are, what they answered, and what can be done. */
export default function RegistrantDrawer({ registrant, questions, files, busy, onStatus, onClose }: RegistrantDrawerProps) {
  const { status } = registrant;
  const tag = registrantTag(registrant);
  const asked = questions.filter(question => registrant.answers && (!question.archived || question.id in registrant.answers));
  return (
    <Dialog
      title="Registration"
      side="right"
      onClose={onClose}
      footer={<>
        {status !== 'cancelled' && <Button variant="dangerQuiet" onClick={() => onStatus('cancelled')} disabled={busy}>Cancel registration</Button>}
        {status === 'attended' && !isWalkIn(registrant) && <Button onClick={() => onStatus('confirmed')} disabled={busy}>Undo attendance</Button>}
        {status === 'cancelled' && <Button variant="primary" onClick={() => onStatus('confirmed')} loading={busy}>Restore registration</Button>}
        {(status === 'confirmed' || status === 'pending') && <Button variant="primary" onClick={() => onStatus('attended')} loading={busy}>Mark attended</Button>}
      </>}
    >
      <div className="flex items-center gap-3">
        <Avatar name={registrantName(registrant)} url={registrant.avatar_url} />
        <div className="min-w-0">
          <p className="text-base font-bold break-words">{registrantName(registrant)}</p>
          <Tag tone={tag.tone}>{tag.label}</Tag>
        </div>
      </div>
      <dl className="mt-5 space-y-3 text-sm">
        <Fact term="Student number">{registrant.student_number || 'Not given'}</Fact>
        <Fact term="Class">{classLabel(registrant) || 'Not given'}</Fact>
        <Fact term="Email"><span className="break-all">{registrant.email}</span></Fact>
        {!isWalkIn(registrant) && <Fact term="Registered">{fullTime(registrant.registered_at)}</Fact>}
        {registrant.attended_at && status === 'attended' && <Fact term="Arrived">{fullTime(registrant.attended_at)}</Fact>}
      </dl>
      {asked.length > 0 && (
        <div className="mt-6 border-t border-line pt-5">
          <h3 className="pb-3 text-sm font-bold">Answers</h3>
          <dl className="space-y-4 text-sm">
            {asked.map(question => <Answer key={question.id} question={question} registrant={registrant} files={files} />)}
          </dl>
        </div>
      )}
    </Dialog>
  );
}

function Fact({ term, children }: { term: string; children: ReactNode }) {
  return <div className="grid grid-cols-[8.5rem_minmax(0,1fr)] gap-3"><dt className="text-ink-soft">{term}</dt><dd className="font-medium">{children}</dd></div>;
}

function Answer({ question, registrant, files }: { question: FormQuestion; registrant: Registrant; files: FileNames }) {
  const answer = registrant.answers?.[question.id];
  return (
    <div>
      <dt className="text-ink-soft break-words">{question.label}</dt>
      <dd className="pt-0.5 font-medium break-words whitespace-pre-wrap">
        {answer === undefined ? <span className="font-normal text-ink-soft">No answer</span>
          : question.type === 'file' ? <FileButton id={String(answer)} name={files.get(String(answer)) ?? 'file'} />
            : typeof answer === 'object' && !Array.isArray(answer)
              ? <ul className="space-y-0.5">{Object.entries(answer).map(([row, column]) => <li key={row}><span className="font-normal">{row}</span> {column}</li>)}</ul>
              : registrantAnswer(question, registrant, files)}
      </dd>
    </div>
  );
}

export function FileButton({ id, name }: { id: string; name: string }) {
  const { showToast } = useAdmin();
  const [busy, setBusy] = useState(false);
  async function open() {
    setBusy(true);
    try {
      await downloadFormFile(id, name);
    } catch (error) {
      showToast(error instanceof Error ? error.message : 'The file could not be opened.', 'error');
    } finally {
      setBusy(false);
    }
  }
  return (
    <Button size="sm" className="max-w-full" onClick={() => void open()} loading={busy}>
      {!busy && <Download size={15} aria-hidden="true" className="shrink-0" />}
      <span className="truncate">{name}</span>
    </Button>
  );
}
