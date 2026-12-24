import type { Lesson } from '../../lib/planner';

export function Lessons({ lessons }: { lessons: Lesson[] }) {
  return (
    <ul className="ts-lessons">
      {lessons.map((l) => (
        <li key={l.id}>
          <span className="time">{l.startTime}</span>
          <span>
            {l.title}
            {l.room && <span className="room"> · {l.room}</span>}
          </span>
        </li>
      ))}
    </ul>
  );
}
