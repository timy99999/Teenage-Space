import { useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import logo from '../assets/logo-ts.png';
import { supabase } from '../lib/supabase';
import { api } from '../lib/api';
import { useAuth } from '../contexts/AuthContext';
import { useUI } from '../contexts/UIContext';
import { trackFeature } from '../lib/tracking';
import { DateField } from '../components/DateField';
import { InterestPicker } from '../components/InterestPicker';
import type { Profile } from '../types';

/** Supabase Auth errors are English; map the ones users actually hit to Russian. */
function authErrorText(e: unknown, fallback: string): string {
  const err = e as { code?: string; status?: number; message?: string } | null;
  const code = err?.code ?? '';
  if (code === 'over_email_send_rate_limit' || code === 'over_request_rate_limit' || err?.status === 429) {
    return 'Слишком много попыток. Подождите пару минут и попробуйте снова.';
  }
  if (code === 'otp_disabled' || code === 'user_not_found') return 'Аккаунт с такой почтой не найден';
  if (code === 'email_address_invalid' || code === 'validation_failed') return 'Проверьте адрес почты';
  return fallback;
}

type View = 'start' | 'login' | 'reg1' | 'reg2' | 'reg3' | 'interests' | 'forgot1' | 'forgot2' | 'forgot3';

export function AuthPage() {
  const navigate = useNavigate();
  const { refreshProfile } = useAuth();
  const { flash } = useUI();

  // A sign-up button elsewhere on the site leads straight to the form.
  const wantsSignUp = useLocation().state?.view === 'reg1';
  const [view, setView] = useState<View>(wantsSignUp ? 'reg1' : 'start');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [resendLeft, setResendLeft] = useState(0);
  const resendTimer = useRef<number>();

  const [loginUser, setLoginUser] = useState('');
  const [loginPass, setLoginPass] = useState('');

  const [lastName, setLastName] = useState('');
  const [name, setName] = useState('');
  const [birth, setBirth] = useState('');
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');

  const [username, setUsername] = useState('');
  const [pw, setPw] = useState('');
  const [pw2, setPw2] = useState('');
  const [policyAccepted, setPolicyAccepted] = useState(false);

  const [interests, setInterests] = useState<string[]>([]);
  const [notify, setNotify] = useState(false);

  useEffect(() => () => window.clearInterval(resendTimer.current), []);

  // This page renders outside AppLayout, so useTrackPageView never fires for it —
  // the whole signup funnel was invisible. These events are the funnel; they work
  // for anonymous visitors too, since the session id alone carries them.
  useEffect(() => {
    trackFeature('auth_open');
  }, []);

  function startResend() {
    setResendLeft(30);
    window.clearInterval(resendTimer.current);
    resendTimer.current = window.setInterval(() => {
      setResendLeft((v) => {
        if (v <= 1) {
          window.clearInterval(resendTimer.current);
          return 0;
        }
        return v - 1;
      });
    }, 1000);
  }

  async function finishSignIn() {
    await refreshProfile();
    navigate('/');
  }

  async function onLogin() {
    if (!loginUser || !loginPass) {
      setError('Заполните оба поля');
      return;
    }
    setError('');
    setBusy(true);
    trackFeature('auth_login_submit');
    try {
      const { email: resolvedEmail } = await api.get<{ email: string }>(
        `/auth/lookup-email?username=${encodeURIComponent(loginUser)}`
      );
      const { error: signInError } = await supabase.auth.signInWithPassword({ email: resolvedEmail, password: loginPass });
      if (signInError) throw signInError;
      trackFeature('auth_login_success');
      await finishSignIn();
    } catch {
      setError('Неверный username или пароль');
    } finally {
      setBusy(false);
    }
  }

  async function onReg1() {
    if (!lastName || !name || !birth || !email) {
      setError('Заполните все поля');
      return;
    }
    setError('');
    setBusy(true);
    try {
      const { error: otpError } = await supabase.auth.signInWithOtp({ email, options: { shouldCreateUser: true } });
      if (otpError) throw otpError;
      trackFeature('auth_reg_step1');
      setView('reg2');
      startResend();
    } catch (e) {
      setError(authErrorText(e, 'Не удалось отправить код'));
    } finally {
      setBusy(false);
    }
  }

  async function onReg2() {
    if (!code || code.length < 4) {
      setError('Введите код из письма');
      return;
    }
    setError('');
    setBusy(true);
    try {
      const { error: verifyError } = await supabase.auth.verifyOtp({ email, token: code, type: 'email' });
      if (verifyError) throw verifyError;
      trackFeature('auth_reg_step2');
      setView('reg3');
    } catch {
      setError('Неверный код подтверждения');
    } finally {
      setBusy(false);
    }
  }

  async function onReg3() {
    if (!/^[A-Za-z0-9_]{4,15}$/.test(username)) {
      setError('Username: латиница, цифры и _, от 4 до 15 символов');
      return;
    }
    if (username.toLowerCase() === 'admin') {
      setError('Этот Username уже занят');
      return;
    }
    if (!/^(?=.*[A-Za-z]).{8,}$/.test(pw)) {
      setError('Пароль: минимум 8 символов и латинские буквы');
      return;
    }
    if (pw !== pw2) {
      setError('Пароли не совпадают');
      return;
    }
    if (!policyAccepted) {
      setError('Нужно принять Политику конфиденциальности');
      return;
    }
    setError('');
    setBusy(true);
    trackFeature('auth_reg_step3');
    try {
      const { error: pwError } = await supabase.auth.updateUser({ password: pw });
      if (pwError) throw pwError;
      await api.patch<Profile>('/profile', { username, name, lastName, birthDate: birth, policyAccepted: true });
      trackFeature('auth_reg_success');
      flash('Аккаунт создан');
      setView('interests');
    } catch (e) {
      setError(authErrorText(e, e instanceof Error ? e.message : 'Не удалось создать аккаунт'));
    } finally {
      setBusy(false);
    }
  }

  async function onSaveInterests() {
    if (!interests.length) {
      setError('Выберите хотя бы один интерес или пропустите этот шаг');
      return;
    }
    setError('');
    setBusy(true);
    try {
      await api.patch<Profile>('/profile', { interests, notifOptIn: notify });
      trackFeature('interests_save', String(interests.length));
      await finishSignIn();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Не удалось сохранить интересы');
    } finally {
      setBusy(false);
    }
  }

  // The account already exists at this point — skipping only leaves interests empty.
  async function onSkipInterests() {
    trackFeature('interests_skip');
    await finishSignIn();
  }

  async function onGoogle() {
    trackFeature('auth_google_click');
    await supabase.auth.signInWithOAuth({
      provider: 'google',
      // Without the prompt Google silently signs in with the account the phone used last.
      options: { redirectTo: window.location.origin, queryParams: { prompt: 'select_account' } }
    });
  }

  async function onResend() {
    if (resendLeft > 0) return;
    const { error: otpError } = await supabase.auth.signInWithOtp({ email, options: { shouldCreateUser: view === 'reg2' } });
    if (otpError) {
      setError(authErrorText(otpError, 'Не удалось отправить код'));
      return;
    }
    setError('');
    startResend();
    flash('Код отправлен ещё раз');
  }

  async function onForgot1() {
    if (!email) {
      setError('Введите email');
      return;
    }
    setError('');
    setBusy(true);
    try {
      const { error: otpError } = await supabase.auth.signInWithOtp({ email, options: { shouldCreateUser: false } });
      if (otpError) throw otpError;
      trackFeature('auth_forgot_start');
      setView('forgot2');
      startResend();
    } catch (e) {
      setError(authErrorText(e, 'Не удалось отправить код'));
    } finally {
      setBusy(false);
    }
  }

  async function onForgot2() {
    if (!code || code.length < 4) {
      setError('Введите код из письма');
      return;
    }
    setError('');
    setBusy(true);
    try {
      const { error: verifyError } = await supabase.auth.verifyOtp({ email, token: code, type: 'email' });
      if (verifyError) throw verifyError;
      setView('forgot3');
    } catch {
      setError('Неверный код подтверждения');
    } finally {
      setBusy(false);
    }
  }

  async function onForgot3() {
    if (!/^(?=.*[A-Za-z]).{8,}$/.test(pw)) {
      setError('Пароль: минимум 8 символов и латинские буквы');
      return;
    }
    if (pw !== pw2) {
      setError('Пароли не совпадают');
      return;
    }
    setError('');
    setBusy(true);
    try {
      const { error: pwError } = await supabase.auth.updateUser({ password: pw });
      if (pwError) throw pwError;
      trackFeature('auth_forgot_success');
      flash('Пароль изменён');
      await finishSignIn();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Не удалось изменить пароль');
    } finally {
      setBusy(false);
    }
  }

  async function onSkipPassword() {
    setError('');
    await finishSignIn();
  }

  const config: Record<
    View,
    { title: string; hint: string; primary: string; google: boolean; switchLabel: string; resend?: boolean }
  > = {
    start: { title: 'Teenage Space', hint: 'Войдите, чтобы сохранять мероприятия и голосовать', primary: '', google: false, switchLabel: '' },
    login: { title: 'Вход', hint: 'Войдите, чтобы сохранять мероприятия и голосовать', primary: 'Войти', google: true, switchLabel: 'Создать аккаунт' },
    reg1: { title: 'Создать аккаунт', hint: 'Шаг 1 из 4 — расскажите о себе', primary: 'Продолжить', google: true, switchLabel: 'Войти в существующий аккаунт' },
    reg2: { title: 'Подтвердите email', hint: `Мы отправили код на ${email || 'вашу почту'}`, primary: 'Продолжить', google: false, switchLabel: 'Назад', resend: true },
    reg3: { title: 'Почти готово', hint: 'Шаг 3 из 4 — придумайте username и пароль', primary: 'Создать аккаунт', google: false, switchLabel: 'Назад' },
    interests: {
      title: 'Что вам интересно?',
      hint: 'Шаг 4 из 4 — выберите интересы, и мы подберём подходящие возможности',
      primary: 'Сохранить',
      google: false,
      switchLabel: 'Пропустить'
    },
    forgot1: {
      title: 'Восстановление пароля',
      hint: 'Введите email, привязанный к аккаунту — мы отправим код подтверждения',
      primary: 'Отправить код',
      google: false,
      switchLabel: 'Назад ко входу'
    },
    forgot2: { title: 'Подтвердите email', hint: `Мы отправили код на ${email || 'вашу почту'}`, primary: 'Продолжить', google: false, switchLabel: 'Назад', resend: true },
    forgot3: {
      title: 'Новый пароль',
      hint: 'Придумайте новый пароль или пропустите этот шаг и войдите с текущим',
      primary: 'Сохранить пароль',
      google: false,
      switchLabel: 'Пропустить'
    }
  };
  const c = config[view];

  function onPrimary() {
    if (view === 'login') return onLogin();
    if (view === 'reg1') return onReg1();
    if (view === 'reg2') return onReg2();
    if (view === 'reg3') return onReg3();
    if (view === 'interests') return onSaveInterests();
    if (view === 'forgot1') return onForgot1();
    if (view === 'forgot2') return onForgot2();
    return onForgot3();
  }

  function onSwitch() {
    setError('');
    if (view === 'login') setView('reg1');
    else if (view === 'reg1') setView('login');
    else if (view === 'reg2') setView('reg1');
    else if (view === 'reg3') setView('reg2');
    else if (view === 'interests') onSkipInterests();
    else if (view === 'forgot1') setView('login');
    else if (view === 'forgot2') setView('forgot1');
    else onSkipPassword();
  }

  return (
    <div className="ts-auth-page">
      <div className={`ts-auth-box${view === 'interests' ? ' wide' : ''}`}>
        <div className="ts-auth-head">
          <div className="ts-auth-logo">
            <img src={logo} alt="Teenage Space" />
          </div>
          <div className="ts-auth-title">{c.title}</div>
          <div className="ts-auth-hint">{c.hint}</div>
        </div>
        <div className="ts-auth-form">
          {view === 'start' && (
            <>
              <button className="ts-btn-plain-outline" onClick={() => setView('reg1')}>
                Создать аккаунт
              </button>
              <button className="ts-btn-plain-outline" onClick={() => setView('login')}>
                Войти
              </button>
            </>
          )}
          {view === 'login' && (
            <>
              <input className="ts-input auth" placeholder="Username" value={loginUser} onChange={(e) => setLoginUser(e.target.value)} />
              <input
                className="ts-input auth"
                placeholder="Пароль"
                type="password"
                value={loginPass}
                onChange={(e) => setLoginPass(e.target.value)}
              />
              <button
                type="button"
                className="ts-auth-resend"
                onClick={() => {
                  setError('');
                  setView('forgot1');
                }}
              >
                Забыли пароль?
              </button>
            </>
          )}
          {view === 'reg1' && (
            <>
              <input className="ts-input auth" placeholder="Фамилия" value={lastName} onChange={(e) => setLastName(e.target.value)} />
              <input className="ts-input auth" placeholder="Имя" value={name} onChange={(e) => setName(e.target.value)} />
              <DateField value={birth} onChange={setBirth} placeholder="Укажите дату рождения" />
              <input className="ts-input auth" placeholder="Email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} />
            </>
          )}
          {view === 'reg2' && <input className="ts-input auth" placeholder="Код подтверждения" value={code} onChange={(e) => setCode(e.target.value)} />}
          {view === 'reg3' && (
            <>
              <input className="ts-input auth" placeholder="Username" value={username} onChange={(e) => setUsername(e.target.value)} />
              <input className="ts-input auth" placeholder="Пароль" type="password" value={pw} onChange={(e) => setPw(e.target.value)} />
              <input className="ts-input auth" placeholder="Повторите пароль" type="password" value={pw2} onChange={(e) => setPw2(e.target.value)} />
              <div className="ts-consent-row">
                <input
                  id="reg-policy-check"
                  type="checkbox"
                  checked={policyAccepted}
                  onChange={(e) => setPolicyAccepted(e.target.checked)}
                />
                <label htmlFor="reg-policy-check">
                  Я принимаю{' '}
                  <a href="/privacy" target="_blank" rel="noreferrer">
                    Политику конфиденциальности
                  </a>{' '}
                  Teenage Space
                </label>
              </div>
            </>
          )}
          {view === 'interests' && (
            <InterestPicker value={interests} onChange={setInterests} notify={notify} onNotifyChange={setNotify} />
          )}
          {view === 'forgot1' && (
            <input className="ts-input auth" placeholder="Email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} />
          )}
          {view === 'forgot2' && (
            <input className="ts-input auth" placeholder="Код подтверждения" value={code} onChange={(e) => setCode(e.target.value)} />
          )}
          {view === 'forgot3' && (
            <>
              <input className="ts-input auth" placeholder="Новый пароль" type="password" value={pw} onChange={(e) => setPw(e.target.value)} />
              <input className="ts-input auth" placeholder="Повторите новый пароль" type="password" value={pw2} onChange={(e) => setPw2(e.target.value)} />
            </>
          )}

          {view !== 'start' && error && <div className="ts-auth-error">{error}</div>}
          {view !== 'start' && c.resend && (
            <button className="ts-auth-resend" onClick={onResend}>
              {resendLeft > 0 ? `Отправить ещё раз через ${resendLeft} с` : 'Отправить ещё раз'}
            </button>
          )}

          {view !== 'start' && (
            <button
              className="ts-btn-plain-outline"
              style={{ marginTop: 6, border: '1.5px solid var(--ts-violet)', color: 'var(--ts-blue)' }}
              onClick={onPrimary}
              disabled={busy || (view === 'reg3' && !policyAccepted)}
            >
              {c.primary}
            </button>
          )}
          {view !== 'start' && c.google && (
            <button className="ts-btn-plain-outline" onClick={onGoogle}>
              Продолжить с Google
            </button>
          )}
          {view !== 'start' && (
            <button className="ts-auth-switch" onClick={onSwitch} disabled={busy}>
              {c.switchLabel}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
