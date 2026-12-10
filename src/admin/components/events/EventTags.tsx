import type { AdminEvent } from '../../eventData';
import Tag from '../../ui/Tag';

export default function EventTags({ event }: { event: Pick<AdminEvent, 'event_type' | 'category'> }) {
  return (
    <>
      {event.event_type === 'competition' && <Tag tone="strong">Competition</Tag>}
      {event.category === 'priority' && <Tag tone="attention">Priority</Tag>}
    </>
  );
}
