import type { CSSProperties, ReactNode } from 'react';
import type { Planner } from '../../hooks/usePlanner';
import { PRIORITY_COLOR, relativeDay, repeatLabel, repeats, type DayTask } from '../../lib/planner';

interface TaskRowProps {
  item: DayTask;
  today: string;
  planner: Planner;
  onOpen: () => void;
  /** Says which day it was planned for, where that is not clear from the list. */
  showDay?: boolean;
  draggable?: boolean;
  /** Buttons at the end of the row. */
  children?: ReactNode;
  id?: string;
}

export function TaskRow({ item, today, planner, onOpen, showDay, draggable, children, id }: TaskRowProps) {
  const { task, day, done } = item;
  const lateDeadline = !done && !!task.deadlineDay && task.deadlineDay < today;
  const doneSubtasks = task.subtasks.filter((s) => s.done).length;
  const early = repeats(task) && day > today;

  const meta: ReactNode[] = [];
  if (showDay && task.day) meta.push(relativeDay(task.day, today));
  if (task.startTime) meta.push(task.startTime);
  if (task.deadlineDay) {
    meta.push(
      <span className={lateDeadline ? 'late' : ''}>
        дедлайн {relativeDay(task.deadlineDay, today)}
        {task.deadlineTime && ` в ${task.deadlineTime}`}
      </span>
    );
  }
  if (repeats(task)) meta.push(`↻ ${repeatLabel(task)}`);
  if (task.subtasks.length) meta.push(`${doneSubtasks} из ${task.subtasks.length}`);
  if (task.priority === 1 && !done) meta.push('важно');

  return (
    <li
      id={id}
      className={`ts-task${done ? ' done' : ''}`}
      style={{ '--cat': PRIORITY_COLOR[task.priority] } as CSSProperties}
      draggable={draggable}
      onDragStart={(e) => {
        e.dataTransfer.setData('text/plain', task.id);
        e.dataTransfer.effectAllowed = 'move';
      }}
    >
      <button
        type="button"
        role="checkbox"
        aria-checked={done}
        aria-label={`Выполнено: ${task.title}`}
        className="ts-task-check"
        disabled={early}
        title={early ? 'Этот день ещё не наступил' : undefined}
        onClick={() => planner.setDone(task, day, !done)}
      >
        <span>{done && '✓'}</span>
      </button>
      <button type="button" className="ts-task-body" onClick={onOpen}>
        <span className="title">{task.title}</span>
        {meta.length > 0 && (
          <span className="meta">
            {meta.map((m, i) => (
              <span key={i}>{m}</span>
            ))}
          </span>
        )}
      </button>
      {children && <div className="ts-task-actions">{children}</div>}
    </li>
  );
}
