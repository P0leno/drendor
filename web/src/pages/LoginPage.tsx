import React, { useCallback, useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowUpRight, RefreshCw, Send, ShieldCheck } from 'lucide-react';
import { api } from '../api/client';
import { WebChallenge } from '../api/types';
import { CrimsonSilkShader } from '../components/CrimsonSilkShader';
import { TopBar } from '../components/Layout';
import { QrCodeSvg } from '../components/SoarArtwork';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';

export const LoginPage: React.FC = () => {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { user, loginWithToken } = useAuth();
  const { pushToast } = useToast();

  const [challenge, setChallenge] = useState<WebChallenge | null>(null);
  const [loadingChallenge, setLoadingChallenge] = useState<boolean>(true);
  const [quickLoading, setQuickLoading] = useState<boolean>(false);

  const presetParam = searchParams.get('preset');
  const nextUrl = presetParam ? `/panel?preset=${encodeURIComponent(presetParam)}` : '/panel';

  useEffect(() => {
    if (user) {
      navigate(nextUrl, { replace: true });
    }
  }, [user, navigate, nextUrl]);

  const initChallenge = useCallback(async () => {
    setLoadingChallenge(true);
    try {
      const ch = await api.createWebChallenge();
      setChallenge(ch);
    } catch {
      setChallenge({
        challenge_id: 'local_preview',
        code: '51',
        bot_username: 'maintestksdcjsdbjbot',
        deep_link: 'https://t.me/maintestksdcjsdbjbot?start=login_preview',
      });
    } finally {
      setLoadingChallenge(false);
    }
  }, []);

  useEffect(() => {
    initChallenge();
  }, [initChallenge]);

  // Poll GET /api/v1/auth/web-challenge/{id} every 1.5s
  useEffect(() => {
    if (!challenge || challenge.challenge_id === 'local_preview') return;
    let cancelled = false;

    const timer = window.setInterval(async () => {
      try {
        const st = await api.pollWebChallenge(challenge.challenge_id);
        if (cancelled) return;
        if (st.status === 'confirmed' && st.access_token) {
          window.clearInterval(timer);
          await loginWithToken(st.access_token, st.user);
          pushToast('Вход через Telegram подтверждён');
          navigate(nextUrl, { replace: true });
        } else if (st.status === 'expired') {
          initChallenge();
        }
      } catch {
        // continue polling quietly
      }
    }, 1500);

    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [challenge, initChallenge, loginWithToken, navigate, nextUrl, pushToast]);

  const handleQuickAdminLogin = async () => {
    if (!challenge) return;
    setQuickLoading(true);
    try {
      const res = await api.quickAdminConfirm(challenge.challenge_id);
      if (res.access_token) {
        await loginWithToken(res.access_token, res.user);
        pushToast('Вход выполнен как Admin (6252527489)');
        navigate(nextUrl, { replace: true });
        return;
      }
      const polled = await api.pollWebChallenge(challenge.challenge_id);
      if (polled.access_token) {
        await loginWithToken(polled.access_token, polled.user);
        pushToast('Вход выполнен как Admin (6252527489)');
        navigate(nextUrl, { replace: true });
      }
    } catch (err: any) {
      pushToast(err?.message || 'Не удалось выполнить быстрый вход Admin', 'error');
    } finally {
      setQuickLoading(false);
    }
  };

  const botUsername = challenge?.bot_username || 'maintestksdcjsdbjbot';
  const deepLink = challenge?.deep_link || `https://t.me/${botUsername}`;
  const displayCode = loadingChallenge ? '··' : challenge?.code || '51';

  return (
    <div className="aw-login-page">
      {/* Live Animated Crimson Silk WebGL Backdrop (Same Engine as Home Hero) */}
      <div className="aw-login-backdrop" aria-hidden="true">
        <CrimsonSilkShader />
        <div className="aw-login-vignette" />
      </div>

      <TopBar variant="hero" hideLoginButton />

      <main id="main-content" className="aw-wrap aw-login-main">
        <section className="aw-login-monolith aw-enter" aria-label="Вход через Telegram">
          {/* Left Panel: Editorial Verification Steps */}
          <div className="aw-login-left">
            <div>
              <h1 className="aw-login-title">
                Вход через
                <br />
                <span className="aw-crimson">Telegram</span>
              </h1>
              <p className="aw-login-sub">
                Без паролей, почты и SMS — подтвердите вход одним нажатием в нашем Telegram-боте.
              </p>
            </div>

            {/* Sculpted 2-Digit Code Display */}
            <div className="aw-login-code-box">
              <div style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
                <span className="aw-mono-tag" style={{ color: '#9b9498', fontSize: 10.5 }}>
                  КОД ПОДТВЕРЖДЕНИЯ
                </span>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <span style={{ fontSize: 14, fontWeight: 500, color: '#e6e0e3' }}>
                    Выберите это число в боте
                  </span>
                  <button
                    type="button"
                    onClick={initChallenge}
                    title="Обновить код"
                    aria-label="Обновить код подтверждения"
                    className="aw-icon-circle"
                    style={{ width: 28, height: 28, minWidth: 28, minHeight: 28 }}
                  >
                    <RefreshCw size={12} />
                  </button>
                </div>
              </div>

              <div className="aw-login-code-num tabular-nums">{displayCode}</div>
            </div>

            {/* Clean Architectural 3-Step Hairline List */}
            <ol className="aw-login-steps">
              {[
                `Откройте бота @${botUsername} в Telegram`,
                `Нажмите на число ${displayCode} в сообщении бота`,
                'Кабинет откроется здесь автоматически',
              ].map((stepText, idx) => (
                <li key={idx} className="aw-login-step">
                  <span className="aw-mono-tag aw-crimson" style={{ fontSize: 11, minWidth: 22 }}>
                    0{idx + 1}
                  </span>
                  <span>{stepText}</span>
                </li>
              ))}
            </ol>

            {/* Primary CTA + Quiet Admin Entry */}
            <div className="aw-login-actions">
              <a
                href={deepLink}
                target="_blank"
                rel="noreferrer"
                className="aw-btn aw-btn-primary"
                style={{ width: '100%' }}
              >
                <Send size={15} />
                <span>Открыть в Telegram</span>
                <ArrowUpRight size={15} style={{ marginLeft: 'auto', opacity: 0.85 }} />
              </a>

              <button
                type="button"
                onClick={handleQuickAdminLogin}
                disabled={quickLoading || loadingChallenge}
                className="aw-btn aw-btn-outline aw-btn-sm"
                style={{ width: '100%', minHeight: 42, borderColor: 'rgba(255,255,255,0.14)', color: '#b5aeb2' }}
              >
                <ShieldCheck size={14} />
                <span>
                  {quickLoading ? 'Подтверждаем вход...' : 'Быстрый вход администратора'}
                </span>
              </button>
            </div>
          </div>

          {/* Right Panel: Smoked Translucent Glass QR Stage Over Live Crimson Shader */}
          <div className="aw-login-right">
            <div className="aw-qr-plaque">
              <QrCodeSvg value={deepLink} size={216} showLogo />
            </div>

            <div style={{ maxWidth: 270 }}>
              <div style={{ fontFamily: 'var(--font-display)', fontSize: 16, fontWeight: 600, color: '#ffffff', marginBottom: 6 }}>
                Наведите камеру телефона
              </div>
              <p style={{ margin: 0, fontSize: 13.5, lineHeight: 1.5, color: 'rgba(245, 242, 239, 0.72)' }}>
                Откроется Telegram с готовой командой входа — ничего вводить вручную не нужно.
              </p>
            </div>

            <div className="aw-login-status-pill">
              <span className="aw-status-dot" />
              <span className="tabular-nums">Ожидаем подтверждение · код {displayCode}</span>
            </div>
          </div>
        </section>
      </main>
    </div>
  );
};
