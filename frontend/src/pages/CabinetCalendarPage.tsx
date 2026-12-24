import { Link } from 'react-router-dom';
import { EventCalendar } from '../components/EventCalendar';
import { Loader } from '../components/Loader';
import { useCalendar } from '../contexts/CalendarContext';
import { useFavorites } from '../hooks/useFavorites';
import { usePersonalEvents } from '../hooks/usePersonalEvents';
import { usePlanner } from '../hooks/usePlanner';

/** The catalogue's calendar, holding only the events the user has added and their own. */
export function CabinetCalendarPage() {
  const { events, loading, error, reload } = useCalendar();
  const { favorites, toggle } = useFavorites();
  const personal = usePersonalEvents();
  const planner = usePlanner();

  if (loading && events.length === 0) return <Loader />;

  return (
    <>
      {error || personal.error || planner.error ? (
        <div className="ts-cabinet-note" role="alert">
          Не удалось загрузить календарь.{' '}
          <button className="ts-btn-outline small" onClick={() => {
              reload();
              personal.reload();
              planner.reload();
            }}>
            Повторить
          </button>
        </div>
      ) : (
        events.length === 0 &&
        personal.own.length === 0 &&
        planner.tasks.length === 0 && (
          <div className="ts-cabinet-note">
            Здесь будут мероприятия, на которые вы собираетесь. Нажмите «Добавить в календарь» в разделе{' '}
            <Link to="/opportunities">Возможности</Link> или выберите день и добавьте своё.
          </div>
        )
      )}
      <EventCalendar events={events} favorites={favorites} onToggleFav={toggle} personal={personal} planner={planner} />
    </>
  );
}
