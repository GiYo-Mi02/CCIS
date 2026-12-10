import { newEvent } from '../../eventData';
import { useAdmin } from '../../AdminContext';
import Dialog from '../../ui/Dialog';
import EventDetailsForm from './EventDetailsForm';

/** Adds an event, then opens it. */
export default function NewEventDialog({ date, onClose }: { date: string; onClose: () => void }) {
  const { setActiveSection } = useAdmin();
  return (
    <Dialog title="New event" onClose={onClose}>
      <EventDetailsForm event={newEvent(date)} onCancel={onClose} onSaved={event => setActiveSection('events', event.id)} />
    </Dialog>
  );
}
