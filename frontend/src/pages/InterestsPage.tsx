import { useEffect, useState } from 'react';
import { Navigate, useNavigate, useSearchParams } from 'react-router-dom';
import { InterestPicker } from '../components/InterestPicker';
import { Loader } from '../components/Loader';
import { useAuth } from '../contexts/AuthContext';
import { useUI } from '../contexts/UIContext';
import { api } from '../lib/api';
import { trackFeature } from '../lib/tracking';
import type { Profile } from '../types';

/** /profile/interests. With ?welcome=1 it is the last step of a Google sign-up, which
 *  never passes through AuthPage's own steps: "Пропустить" appears and both exits lead
 *  to the home page rather than the profile. */
export function InterestsPage() {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const { session, profile, loading, refreshProfile } = useAuth();
  const { flash } = useUI();
  const [selected, setSelected] = useState<string[]>([]);
  const [notify, setNotify] = useState(false);
  const [busy, setBusy] = useState(false);

  const welcome = params.get('welcome') === '1';
  const exitTo = welcome ? '/' : '/profile';

  // The profile arrives after the first render on a direct visit. Keyed on the id so a
  // background refresh can't overwrite a selection in progress.
  useEffect(() => {
    if (!profile) return;
    setSelected(profile.interests);
    setNotify(profile.notifOptIn);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [profile?.id]);

  if (loading) return <Loader />;
  if (!session) return <Navigate to="/auth" replace />;
  if (!profile) return <Loader />;

  async function onSave() {
    setBusy(true);
    try {
      await api.patch<Profile>('/profile', { interests: selected, notifOptIn: notify });
      trackFeature('interests_save', String(selected.length));
      await refreshProfile();
      flash('Интересы сохранены');
      navigate(exitTo);
    } catch (e) {
      flash(e instanceof Error ? e.message : 'Не удалось сохранить интересы');
    } finally {
      setBusy(false);
    }
  }

  function onSkip() {
    trackFeature('interests_skip');
    navigate(exitTo);
  }

  return (
    <div className="ts-page ts-interests-page">
      <button className="ts-interests-back" aria-label="Выйти без сохранения" onClick={() => navigate(exitTo)}>
        ←
      </button>
      <h1 className="ts-page-title">Интересы</h1>
      <p className="ts-interests-hint">Выберите, что вам интересно, — подберём подходящие возможности</p>
      <InterestPicker value={selected} onChange={setSelected} notify={notify} onNotifyChange={setNotify} />
      <div className="ts-interests-actions">
        <button className="ts-btn-outline" onClick={onSave} disabled={busy}>
          Сохранить
        </button>
        {welcome && (
          <button className="ts-auth-switch" onClick={onSkip} disabled={busy}>
            Пропустить
          </button>
        )}
      </div>
    </div>
  );
}
