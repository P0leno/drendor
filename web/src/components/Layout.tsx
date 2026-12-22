import React, { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { ArrowUpRight, LogOut, Moon, Sun } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import { lockAppleScroll } from '../lib/appleMotion';
import { QrCodeSvg } from './SoarArtwork';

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

      <header className={`aw-topbar ${isDarkSurface ? 'is-dark' : 'is-light'}`}>
        <div className="aw-wrap aw-topbar-inner">
          {/* Official Drendor Brand Combo: 3D Ruby Glass D + Custom Wordmark */}
          <Link to="/" className="aw-brand" aria-label="Drendor — на главную">
            <img
              src="/brand/d-glass-ruby.png"
              alt=""
              aria-hidden="true"
              style={{
                width: 34,
                height: 34,
                objectFit: 'contain',
                display: 'block',
                flexShrink: 0,
              }}
            />
            <img
              src={isDarkSurface ? '/brand/drendor-wordmark-dark.svg' : '/brand/drendor-wordmark-light.svg'}
              alt="Drendor"
              style={{
                height: 36,
                width: 'auto',
                display: 'block',
                objectFit: 'contain',
                marginLeft: -8,
              }}
            />
          </Link>

          {/* True Awwwards Open Editorial Navigation with Kinetic Roll-Up Hover */}
          <nav className="aw-nav-editorial" aria-label="Основная навигация">
            {navItems.map((item) => (
              <Link
                key={item.to}
                to={item.to}
                className="aw-nav-kinetic"
                aria-current={item.active ? 'page' : undefined}
              >
                <span className="aw-nav-roll">
                  <span className="aw-nav-roll-a">{item.label}</span>
                  <span className="aw-nav-roll-b" aria-hidden="true">
                    {item.label}
                  </span>
                </span>
              </Link>
            ))}
          </nav>

          {/* Right Action Cluster — Clean, Asymmetric, Zero Unnecessary Buttons */}
          <div className="aw-topbar-actions">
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

            {!hideLoginButton && !user && (
              <Link to="/login" className="aw-header-primary">
                <span>Создать бота</span>
                <ArrowUpRight size={15} className="aw-header-arrow" />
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

            {/* Minimal Architectural 2-Line Mobile Trigger (No Heavy Border Circle) */}
            <button
              type="button"
              className="aw-hamburger"
              aria-expanded={menuOpen}
              aria-label={menuOpen ? 'Закрыть меню' : 'Открыть меню'}
              onClick={() => setMenuOpen((v) => !v)}
            >
              <svg width="22" height="18" viewBox="0 0 22 18" aria-hidden="true">
                <line
                  x1="1"
                  y1={menuOpen ? '9' : '5.5'}
                  x2="21"
                  y2={menuOpen ? '9' : '5.5'}
                  stroke="currentColor"
                  strokeWidth="1.75"
                  strokeLinecap="round"
                  style={{
                    transformOrigin: '11px 9px',
                    transform: menuOpen ? 'rotate(45deg)' : 'none',
                    transition: 'transform 220ms cubic-bezier(0.22, 1, 0.36, 1)',
                  }}
                />
                <line
                  x1="1"
                  y1={menuOpen ? '9' : '12.5'}
                  x2="21"
                  y2={menuOpen ? '9' : '12.5'}
                  stroke="currentColor"
                  strokeWidth="1.75"
                  strokeLinecap="round"
                  style={{
                    transformOrigin: '11px 9px',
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
              gap: 24,
              padding: '6px 0',
              background: 'transparent',
              border: 'none',
            }}
          >
            <div style={{ maxWidth: 190, textAlign: 'right' }}>
              <div style={{ fontSize: 20, fontWeight: 700, color: '#f5f2ef', marginBottom: 8, letterSpacing: '-0.02em' }}>
                Быстрый вход
              </div>
              <div style={{ fontSize: 14.5, color: '#a39ba0', lineHeight: 1.48 }}>
                Наведите камеру телефона, чтобы открыть кабинет в Telegram
              </div>
            </div>
            <div
              style={{
                background: '#ffffff',
                padding: 12,
                borderRadius: 22,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                flexShrink: 0,
                boxShadow: '0 0 0 1px rgba(255,255,255,0.22), 0 18px 48px rgba(225, 29, 72, 0.24)',
              }}
            >
              <QrCodeSvg value="https://t.me/maintestksdcjsdbjbot" size={188} showLogo />
            </div>
          </a>
        </div>

        <div className="aw-giant-wordmark" aria-hidden="true" style={{ display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <img
            src="/brand/drendor-wordmark-dark.svg"
            alt="DRENDOR"
            style={{
              width: '100%',
              height: 'auto',
              display: 'block',
              objectFit: 'contain',
              userSelect: 'none',
            }}
          />
        </div>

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
          <span style={{ fontSize: 12.5, color: '#8f888c' }}>
            Сделано для быстрых проектов в Telegram
          </span>
        </div>
      </div>
    </footer>
  );
};
