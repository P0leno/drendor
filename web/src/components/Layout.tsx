import React, { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { ArrowLeft, ArrowUpRight, LogOut, Moon, Sun } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import { lockAppleScroll } from '../lib/appleMotion';
import { DrendorStarIcon, QrCodeSvg } from './SoarArtwork';

interface TopBarProps {
  variant?: 'hero' | 'solid';
  hideLoginButton?: boolean;
}

export const TopBar: React.FC<TopBarProps> = ({ variant = 'solid', hideLoginButton = false }) => {
  const { theme, toggleTheme } = useTheme();
  const { user, logout } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const [menuOpen, setMenuOpen] = useState(false);

  const isActive = (path: string) => {
    if (path === '/') return location.pathname === '/';
    return location.pathname.startsWith(path);
  };

  useEffect(() => {
    lockAppleScroll(menuOpen);
    if (!menuOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMenuOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
      lockAppleScroll(false);
    };
  }, [menuOpen]);

  const navItems = [
    { to: '/#presets', label: 'Шаблоны', active: location.pathname === '/' && location.hash === '#presets' },
    { to: user ? '/panel' : '/studio/demo', label: 'Студия', active: isActive('/studio') },
    { to: '/miniapps', label: 'Mini Apps', active: isActive('/miniapps') },
    { to: '/plans', label: 'Тарифы', active: isActive('/plans') },
    ...(user ? [{ to: '/panel', label: 'Панель', active: isActive('/panel') }] : []),
    ...(user?.is_admin ? [{ to: '/admin', label: 'Админ', active: isActive('/admin') }] : []),
  ];

  const isDarkSurface = variant === 'hero' || theme === 'dark';

  return (
    <>
      <a href="#main-content" className="skip-link">
        К содержимому
      </a>

      <header className={`aw-header-shell ${variant === 'hero' ? 'aw-header-shell--hero' : ''}`}>
        <div className={`aw-header-island ${isDarkSurface ? 'is-dark' : 'is-light'}`}>
          {/* Brand Mark */}
          <Link to="/" className="aw-brand" aria-label="Drendor — на главную">
            <span className="aw-brand-badge">
              <DrendorStarIcon size={15} color="#ff385c" />
            </span>
            <span className="aw-brand-word">Drendor</span>
          </Link>

          {/* Contained Awwwards Pill Navigation Rail */}
          <nav className="aw-nav-rail" aria-label="Основная навигация">
            {navItems.map((item) => (
              <Link
                key={item.to}
                to={item.to}
                className="aw-nav-pill"
                aria-current={item.active ? 'page' : undefined}
              >
                {item.label}
              </Link>
            ))}
          </nav>

          {/* Right Action Cluster */}
          <div className="aw-header-actions">
            {variant !== 'hero' && !hideLoginButton && (
              <button
                type="button"
                className="aw-icon-circle"
                onClick={toggleTheme}
                aria-label={theme === 'light' ? 'Включить тёмную тему' : 'Включить светлую тему'}
              >
                {theme === 'light' ? <Moon size={15} /> : <Sun size={15} />}
              </button>
            )}

            {hideLoginButton && !user && (
              <Link to="/" className="aw-header-back-pill">
                <ArrowLeft size={14} />
                <span>На сайт</span>
              </Link>
            )}

            {!hideLoginButton && !user && (
              <Link to="/login" className="aw-cta-magnetic aw-header-cta">
                <span className="aw-cta-magnetic-label">Создать бота</span>
                <span className="aw-cta-magnetic-orb" aria-hidden="true">
                  <ArrowUpRight size={14} />
                </span>
              </Link>
            )}

            {user && (
              <>
                <button
                  type="button"
                  onClick={() => navigate('/panel')}
                  className="aw-user-pill"
                >
                  <span style={{ maxWidth: 108, overflow: 'hidden', textOverflow: 'ellipsis' }}>
                    {user.username ? `@${user.username}` : user.first_name}
                  </span>
                  <span className="user-plan-chip">
                    {user.is_admin ? 'OWNER' : user.plan.toUpperCase()}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    logout();
                    navigate('/');
                  }}
                  className="aw-icon-circle"
                  aria-label="Выйти из аккаунта"
                  title="Выйти"
                >
                  <LogOut size={15} />
                </button>
              </>
            )}

            {/* Sculpted 2-Line Mobile Trigger */}
            <button
              type="button"
              className="aw-hamburger"
              aria-expanded={menuOpen}
              aria-label={menuOpen ? 'Закрыть меню' : 'Открыть меню'}
              onClick={() => setMenuOpen((v) => !v)}
            >
              <svg width="16" height="16" viewBox="0 0 18 18" aria-hidden="true">
                <line
                  x1="2"
                  y1={menuOpen ? '9' : '6'}
                  x2="16"
                  y2={menuOpen ? '9' : '6'}
                  stroke="currentColor"
                  strokeWidth="1.65"
                  strokeLinecap="round"
                  style={{
                    transformOrigin: '9px 9px',
                    transform: menuOpen ? 'rotate(45deg)' : 'none',
                    transition: 'transform 220ms cubic-bezier(0.22, 1, 0.36, 1)',
                  }}
                />
                <line
                  x1="2"
                  y1={menuOpen ? '9' : '12'}
                  x2="16"
                  y2={menuOpen ? '9' : '12'}
                  stroke="currentColor"
                  strokeWidth="1.65"
                  strokeLinecap="round"
                  style={{
                    transformOrigin: '9px 9px',
                    transform: menuOpen ? 'rotate(-45deg)' : 'none',
                    transition: 'transform 220ms cubic-bezier(0.22, 1, 0.36, 1)',
                  }}
                />
              </svg>
            </button>
          </div>
        </div>
      </header>

      {/* Editorial Fullscreen Mobile Menu */}
      {menuOpen && (
        <div className="aw-mobile-drawer" role="dialog" aria-label="Мобильная навигация">
          <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
            {navItems.map((item, idx) => (
              <Link
                key={item.to}
                to={item.to}
                onClick={() => setMenuOpen(false)}
                className="aw-drawer-link"
              >
                <span className="aw-mono-tag aw-crimson" style={{ fontSize: 11 }}>
                  {String(idx + 1).padStart(2, '0')}
                </span>
                <span>{item.label}</span>
                <ArrowUpRight size={18} style={{ marginLeft: 'auto', opacity: 0.45 }} />
              </Link>
            ))}
          </div>

          <div style={{ marginTop: 'auto', paddingTop: 24, display: 'flex', flexDirection: 'column', gap: 10 }}>
            {!user && (
              <Link
                to="/login"
                onClick={() => setMenuOpen(false)}
                className="aw-btn aw-btn-primary"
                style={{ width: '100%' }}
              >
                <span>Войти через Telegram</span>
                <ArrowUpRight size={16} />
              </Link>
            )}
            <Link
              to="/studio/demo"
              onClick={() => setMenuOpen(false)}
              className="aw-btn aw-btn-outline"
              style={{ width: '100%' }}
            >
              <span>Попробовать студию</span>
            </Link>
          </div>
        </div>
      )}
    </>
  );
};

/**
 * Awwwards Integrated Closing Section & Editorial Wordmark Footer (`footer.closing`)
 */
export const SoarFooter: React.FC = () => {
  const { user } = useAuth();

  return (
    <footer className="aw-closing-footer">
      <div className="aw-wrap">
        {/* Row 1: Editorial Closing CTA + Centered-Logo QR Card */}
        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'flex-end',
            justifyContent: 'space-between',
            gap: 32,
          }}
        >
          <div style={{ maxWidth: 680 }}>
            <div className="aw-mono-tag aw-crimson" style={{ marginBottom: 14 }}>
              7 ДНЕЙ PRO БЕСПЛАТНО · СТАРТ БЕЗ ПРИВЯЗКИ КАРТЫ
            </div>
            <h2 className="aw-h2" style={{ color: '#f5f2ef', marginBottom: 26 }}>
              Запустите бота и Mini App для вашего проекта уже сегодня.
            </h2>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12 }}>
              <Link to={user ? '/panel' : '/login'} className="aw-btn aw-btn-primary">
                <span>Создать бота</span>
                <ArrowUpRight size={16} />
              </Link>
              <Link to="/studio/demo" className="aw-btn aw-btn-outline">
                <span>Попробовать студию</span>
              </Link>
            </div>
          </div>

          <a
            href="https://t.me/maintestksdcjsdbjbot"
            target="_blank"
            rel="noreferrer"
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 16,
              padding: 14,
              borderRadius: 20,
              background: '#131113',
              border: '1px solid rgba(255,255,255,0.12)',
            }}
          >
            <div style={{ background: '#ffffff', padding: 8, borderRadius: 14, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              <QrCodeSvg value="https://t.me/maintestksdcjsdbjbot" size={96} showLogo />
            </div>
            <div style={{ maxWidth: 165 }}>
              <div className="aw-mono-tag" style={{ color: '#ff385c', marginBottom: 4 }}>TELEGRAM</div>
              <div style={{ fontSize: 14, fontWeight: 600, color: '#f5f2ef', marginBottom: 3 }}>
                Быстрый вход
              </div>
              <div style={{ fontSize: 12.5, color: '#9b9498', lineHeight: 1.4 }}>
                Наведите камеру, чтобы открыть кабинет
              </div>
            </div>
          </a>
        </div>

        {/* Monumental Edge-to-Edge Editorial Wordmark */}
        <div className="aw-giant-wordmark" aria-hidden="true">
          DRENDOR<span style={{ color: '#e11d48' }}>.</span>
        </div>

        {/* Row 2: Equal-Edge 5-Column Directory */}
        <div className="aw-footer-cols">
          <div>
            <h4>Платформа</h4>
            <ul>
              <li><Link to="/studio/demo">Визуальный редактор</Link></li>
              <li><Link to="/#presets">Готовые шаблоны</Link></li>
              <li><Link to="/miniapps">Конструктор Mini Apps</Link></li>
              <li><Link to="/plans">Тарифы</Link></li>
            </ul>
          </div>
          <div>
            <h4>Мини-приложения</h4>
            <ul>
              <li><Link to="/miniapps?template=shop">Интернет-магазин</Link></li>
              <li><Link to="/miniapps?template=vpn">Подписки и доступы</Link></li>
              <li><Link to="/miniapps?template=case">Бонусы и розыгрыши</Link></li>
              <li><Link to="/miniapps?template=course">Онлайн-курсы и клубы</Link></li>
            </ul>
          </div>
          <div>
            <h4>Оплата 0%</h4>
            <ul>
              <li><Link to="/plans">Telegram Stars</Link></li>
              <li><Link to="/plans">CryptoBot (USDT)</Link></li>
              <li><Link to="/plans">xRocket (TON)</Link></li>
              <li><Link to="/plans">СБП и банковские карты</Link></li>
            </ul>
          </div>
          <div>
            <h4>Кабинет</h4>
            <ul>
              <li><Link to="/login">Вход через Telegram</Link></li>
              <li><Link to="/panel">Мои боты</Link></li>
              <li><Link to="/miniapps">Поддомены *.drendor.com</Link></li>
            </ul>
          </div>
          <div>
            <h4>Поддержка</h4>
            <ul>
              <li><a href="https://t.me/maintestksdcjsdbjbot" target="_blank" rel="noreferrer">Telegram-бот Drendor</a></li>
              <li><a href="https://t.me/testclienthdbfvjhbdbot" target="_blank" rel="noreferrer">Пример готового бота</a></li>
              <li><Link to="/plans">Пробный период 7 дней</Link></li>
            </ul>
          </div>
        </div>

        <div
          style={{
            paddingTop: 22,
            borderTop: '1px solid rgba(255, 255, 255, 0.08)',
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 14,
            fontSize: 12.5,
            color: '#7c7579',
          }}
        >
          <span>© 2026 Drendor. Все права защищены.</span>
          <span className="aw-mono-tag" style={{ fontSize: 11, color: '#7c7579' }}>
            DRENDOR.COM · ОБЛАЧНАЯ ПЛАТФОРМА TELEGRAM-БОТОВ И MINI APPS
          </span>
        </div>
      </div>
    </footer>
  );
};
