export function HabitStreak({ days }: { days: number }) {
  return (
    <span className={`ts-habit-streak${days ? '' : ' zero'}`} title="Сколько запланированных дней подряд выполнено">
      <span aria-hidden="true">🔥</span> {days} дн.
    </span>
  );
}
