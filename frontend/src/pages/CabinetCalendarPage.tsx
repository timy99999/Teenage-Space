import { Link } from 'react-router-dom';
import { EventCalendar } from '../components/EventCalendar';
import { Loader } from '../components/Loader';
import { useCalendar } from '../contexts/CalendarContext';
import { useFavorites } from '../hooks/useFavorites';

/** The catalogue's calendar, holding only the events the user has added. */
export function CabinetCalendarPage() {
  const { events, loading, error, reload } = useCalendar();
  const { favorites, toggle } = useFavorites();

  if (loading && events.length === 0) return <Loader />;

  return (
    <>
      {error ? (
        <div className="ts-cabinet-note" role="alert">
          Не удалось загрузить календарь.{' '}
          <button className="ts-btn-outline small" onClick={reload}>
            Повторить
          </button>
        </div>
      ) : (
        events.length === 0 && (
          <div className="ts-cabinet-note">
            Здесь будут мероприятия, на которые вы собираетесь. Нажмите «Добавить в календарь» в разделе{' '}
            <Link to="/opportunities">Возможности</Link>.
          </div>
        )
      )}
      <EventCalendar events={events} favorites={favorites} onToggleFav={toggle} />
    </>
  );
}
