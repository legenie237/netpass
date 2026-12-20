import React, { useState } from 'react';
import { Globe, Lock } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import type { Lang, PortalMe } from '../types';

interface LoginPageProps {
  portalInfo: PortalMe | null;
  lang: Lang;
  onToggleLang: () => void;
  onSignedIn: () => void;
}

function formatSizeMb(bytes: number, lang: Lang): string {
  const num = Number((bytes / 1e6).toFixed(1)).toLocaleString(lang === 'en' ? 'en-US' : 'fr-FR');
  return `${num} ${lang === 'en' ? 'MB' : 'Mo'}`;
}

const EASE = [0.16, 1, 0.3, 1] as const;

export function LoginPage({ portalInfo, lang, onToggleLang, onSignedIn }: LoginPageProps) {
  const t = (fr: string, en: string) => (lang === 'en' ? en : fr);

  const [login, setLogin] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const android = portalInfo?.apps?.android;
  const windows = portalInfo?.apps?.windows;
  const linux = portalInfo?.apps?.linux;
  const guide = portalInfo?.guide;
  const community = portalInfo?.community || [];

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    if (!login.trim() || !password) {
      setError(t('Indiquez votre identifiant et votre mot de passe.', 'Enter your login and password.'));
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch('/api/v1/portal/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ login: login.trim(), password }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error || t('Connexion impossible pour le moment. Réessayez.', 'Sign-in is unavailable right now. Please retry.'));
        return;
      }
      onSignedIn();
    } catch {
      setError(t('Connexion au service interrompue. Vérifiez Internet et réessayez.', 'Connection to the service was interrupted. Check Internet and retry.'));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="min-h-screen flex flex-col bg-[#F0F8F8] dark:bg-[#041313] text-[#022525] dark:text-[#E9F9F8] px-4 relative overflow-x-hidden">
      {/* Subtle ambient glow without breaking layout */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed top-[-140px] right-[-120px] w-[420px] h-[420px] rounded-full bg-[#137C7C]/[0.07] dark:bg-[#137C7C]/[0.14] blur-3xl"
      />

      {/* Header */}
      <motion.header
        initial={{ opacity: 0, y: -8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.35, ease: EASE }}
        className="relative z-10 w-full max-w-[1080px] mx-auto flex items-center gap-3 py-4 sm:py-5"
      >
        <div className="w-[38px] h-[38px] rounded-[11px] bg-white flex items-center justify-center shadow-[0_0_0_1px_#D9EBEA] dark:shadow-[0_0_0_1px_#0B3333] shrink-0 overflow-hidden">
          <img src="/netpass-logo.png" alt="Netpass" referrerPolicy="no-referrer" className="w-[84%] h-[84%] object-contain" />
        </div>
        <b className="text-[20px] font-semibold tracking-tight">Netpass</b>
        <a
          href="#connexion"
          className="ml-auto md:hidden inline-flex items-center gap-1.5 bg-[#D3F3F2] dark:bg-[#033030] text-[#137C7C] dark:text-[#19C7C8] border border-[#D9EBEA] dark:border-[#0B3333] rounded-full px-3.5 min-h-[40px] text-[13px] font-semibold whitespace-nowrap shrink-0 active:scale-[0.97] transition-transform"
        >
          <Lock className="w-3.5 h-3.5" />
          <span>{t('Espace revendeur', 'Reseller area')}</span>
        </a>
      </motion.header>

      {/* Main split layout matching geny.payool.net */}
      <main className="relative z-10 flex-1 w-full max-w-[1080px] mx-auto grid grid-cols-1 md:grid-cols-[minmax(0,1fr)_minmax(0,400px)] items-center gap-6 md:gap-12 py-2 pb-6">
        {/* Left side: Hero, Apps, Community (order 2 on mobile, order 1 on desktop) */}
        <motion.div
          initial={{ opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.45, ease: EASE, delay: 0.05 }}
          className="order-2 md:order-1 flex flex-col gap-[22px] min-w-0"
        >
          <div>
            <h1 className="text-[clamp(28px,4.4vw,48px)] leading-[1.06] font-bold tracking-[-0.02em] m-0">
              <span>{t('Votre pass internet.', 'Your internet pass.')}</span>
              <br />
              <span>{t('En ', 'With ')}</span>
              <span className="font-serif italic text-[#D92D20] dark:text-[#FF6B6B]">Mobile Money</span>.
            </h1>
            <p className="mt-2.5 text-[#567777] dark:text-[#9FC0C0] max-w-[480px] text-[15px] leading-[1.5]">
              {t(
                'Installez l’application sur votre téléphone Android ou votre ordinateur Windows, puis achetez votre code auprès d’un revendeur agréé de la communauté.',
                'Install the app on your Android phone or Windows computer, then buy your code from an approved reseller of the community.'
              )}
            </p>
          </div>

          {/* Installer Geny */}
          <section className="flex flex-col gap-2.5" aria-labelledby="appsTitle">
            <h2
              id="appsTitle"
              className="text-[13px] font-bold tracking-[0.05em] uppercase text-[#567777] dark:text-[#9FC0C0]"
            >
              {t('Installer l’application', 'Install the app')}
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {/* Android */}
              <motion.a
                whileHover={{ y: -2 }}
                whileTap={{ scale: 0.985 }}
                transition={{ duration: 0.16, ease: EASE }}
                href={android?.url || '/api/v1/app/android2.apk'}
                download="Netpass.apk"
                className="flex items-center gap-[13px] min-h-[62px] px-[15px] py-[11px] rounded-[16px] text-white bg-gradient-to-br from-[#039999] to-[#0F6D6D] shadow-[0_8px_22px_rgba(15,109,109,0.24)] hover:brightness-105 transition-[filter] focus-visible:outline-2 focus-visible:outline-[#039999]"
              >
                <span className="flex-none inline-flex items-center justify-center w-9 h-9 p-[7px] rounded-[11px] bg-white text-[#0F6D6D]">
                  <svg viewBox="0 0 24 24" className="w-full h-full" aria-hidden="true">
                    <path
                      fill="#3DDC84"
                      d="M17.6 9.48l1.84-3.18c.16-.31.04-.69-.26-.85a.64.64 0 0 0-.83.22l-1.88 3.24a11.43 11.43 0 0 0-8.94 0L5.65 5.67a.64.64 0 0 0-.87-.2c-.28.18-.37.54-.22.83L6.4 9.48A10.78 10.78 0 0 0 1 18h22a10.78 10.78 0 0 0-5.4-8.52M7 15.25a1.25 1.25 0 1 1 0-2.5 1.25 1.25 0 0 1 0 2.5m10 0a1.25 1.25 0 1 1 0-2.5 1.25 1.25 0 0 1 0 2.5"
                    />
                  </svg>
                </span>
                <div>
                  <b className="block text-[15px] leading-[1.25]">Android</b>
                  <span className="block text-[12px] opacity-85 tabular-nums">
                    Android 8+{android?.size ? ` · ${formatSizeMb(android.size, lang)}` : ` · ${t('Nouvelle version', 'New version')}`}
                  </span>
                </div>
                <i className="ml-auto not-italic text-[18px] leading-none opacity-85" aria-hidden="true">
                  ↓
                </i>
              </motion.a>

              {/* Windows */}
              <motion.a
                whileHover={{ y: -2 }}
                whileTap={{ scale: 0.985 }}
                transition={{ duration: 0.16, ease: EASE }}
                href={windows?.url || '/api/v1/app/windows2.exe'}
                download="Netpass.exe"
                className="flex items-center gap-[13px] min-h-[62px] px-[15px] py-[11px] rounded-[16px] text-white bg-gradient-to-br from-[#039999] to-[#0F6D6D] shadow-[0_8px_22px_rgba(15,109,109,0.24)] hover:brightness-105 transition-[filter] focus-visible:outline-2 focus-visible:outline-[#039999]"
              >
                <span className="flex-none inline-flex items-center justify-center w-9 h-9 p-[7px] rounded-[11px] bg-white text-[#0F6D6D]">
                  <svg viewBox="0 0 128 128" className="w-full h-full" aria-hidden="true">
                    <path
                      fill="#0078d4"
                      d="M67.328 67.331h60.669V128H67.328zm-67.325 0h60.669V128H.003zM67.328 0h60.669v60.669H67.328zM.003 0h60.669v60.669H.003z"
                    />
                  </svg>
                </span>
                <div>
                  <b className="block text-[15px] leading-[1.25]">Windows</b>
                  <span className="block text-[12px] opacity-85 tabular-nums">
                    Windows 10 / 11{windows?.size ? ` · ${formatSizeMb(windows.size, lang)}` : ` · ${t('Nouvelle version', 'New version')}`}
                  </span>
                </div>
                <i className="ml-auto not-italic text-[18px] leading-none opacity-85" aria-hidden="true">
                  ↓
                </i>
              </motion.a>

              {/* Linux */}
              <motion.a
                whileHover={{ y: -2 }}
                whileTap={{ scale: 0.985 }}
                transition={{ duration: 0.16, ease: EASE }}
                href={linux?.url || '/api/v1/app/linux-amd64.deb'}
                download="Netpass-linux-amd64.deb"
                className="flex items-center gap-[13px] min-h-[62px] px-[15px] py-[11px] rounded-[16px] text-white bg-gradient-to-br from-[#039999] to-[#0F6D6D] shadow-[0_8px_22px_rgba(15,109,109,0.24)] hover:brightness-105 transition-[filter] focus-visible:outline-2 focus-visible:outline-[#039999]"
              >
                <span className="flex-none inline-flex items-center justify-center w-9 h-9 p-[7px] rounded-[11px] bg-white text-[#0F6D6D]">
                  <svg viewBox="0 0 24 24" className="w-full h-full" aria-hidden="true">
                    <circle cx="12" cy="12" r="10" fill="#E95420" />
                    <circle cx="12" cy="12" r="4.2" fill="none" stroke="#fff" strokeWidth="1.8" />
                    <circle cx="6.2" cy="12" r="1.7" fill="#fff" />
                    <circle cx="14.9" cy="7" r="1.7" fill="#fff" />
                    <circle cx="14.9" cy="17" r="1.7" fill="#fff" />
                  </svg>
                </span>
                <div>
                  <b className="block text-[15px] leading-[1.25]">Linux</b>
                  <span className="block text-[12px] opacity-85 tabular-nums">
                    Ubuntu / Debian (.deb){linux?.size ? ` · ${formatSizeMb(linux.size, lang)}` : ''}
                  </span>
                </div>
                <i className="ml-auto not-italic text-[18px] leading-none opacity-85" aria-hidden="true">
                  ↓
                </i>
              </motion.a>

              {/* Guide PDF */}
              <motion.a
                whileHover={{ y: -2 }}
                whileTap={{ scale: 0.985 }}
                transition={{ duration: 0.16, ease: EASE }}
                href={guide?.url || '/api/v1/guide.pdf'}
                download="Netpass_Guide.pdf"
                className="flex items-center gap-[13px] min-h-[62px] px-[15px] py-[11px] rounded-[16px] bg-[#D3F3F2] dark:bg-[#033030] text-[#137C7C] dark:text-[#19C7C8] border border-[#D9EBEA] dark:border-[#0B3333] hover:brightness-105 transition-[filter]"
              >
                <span className="flex-none inline-flex items-center justify-center w-9 h-9 p-[7px] rounded-[11px] bg-[#137C7C] dark:bg-[#19C7C8] text-white dark:text-[#041313]">
                  <svg
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2.2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    className="w-full h-full"
                    aria-hidden="true"
                  >
                    <path d="M14 2.5H6.5a2 2 0 0 0-2 2v15a2 2 0 0 0 2 2h11a2 2 0 0 0 2-2V8z" />
                    <path d="M14 2.5V8h5.5" />
                    <path d="M8.5 13h7" />
                    <path d="M8.5 17h5" />
                  </svg>
                </span>
                <div>
                  <b className="block text-[15px] leading-[1.25]">{t('Guide d’utilisation', 'User guide')}</b>
                  <span className="block text-[12px] opacity-85 tabular-nums">
                    {t('Mode d’emploi en images', 'Illustrated how-to')} · PDF ·{' '}
                    {guide?.size ? formatSizeMb(guide.size, lang) : '2,6 Mo'}
                  </span>
                </div>
                <i className="ml-auto not-italic text-[18px] leading-none opacity-85" aria-hidden="true">
                  ↓
                </i>
              </motion.a>
            </div>
          </section>

          {/* Communauté Geny */}
          {community.length > 0 && (
            <section className="flex flex-col gap-2.5" aria-labelledby="communityTitle">
              <h2
                id="communityTitle"
                className="text-[13px] font-bold tracking-[0.05em] uppercase text-[#567777] dark:text-[#9FC0C0]"
              >
                {t('Communauté Netpass', 'Netpass community')}
              </h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {community.map((item) => {
                  let host = 'whatsapp.com';
                  try {
                    host = new URL(item.url).hostname.replace(/^www\./, '');
                  } catch {}
                  const isWhatsapp = /whatsapp\.com|wa\.me/i.test(host);
                  return (
                    <motion.a
                      whileHover={{ y: -2 }}
                      whileTap={{ scale: 0.985 }}
                      transition={{ duration: 0.16, ease: EASE }}
                      key={item.url}
                      href={item.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex items-center gap-[13px] min-h-[62px] px-[15px] py-[11px] rounded-[16px] bg-white dark:bg-[#032020] text-[#022525] dark:text-[#E9F9F8] border border-[#D9EBEA] dark:border-[#0B3333] hover:border-[#137C7C] dark:hover:border-[#19C7C8] transition-colors shadow-[0_1px_2px_rgba(2,37,37,0.04),0_10px_28px_rgba(2,37,37,0.06)] dark:shadow-none"
                    >
                      <span
                        className={`flex-none inline-flex items-center justify-center w-9 h-9 p-[7px] rounded-[11px] text-white ${
                          isWhatsapp ? 'bg-[#25D366]' : 'bg-[#137C7C]'
                        }`}
                      >
                        <svg
                          viewBox="0 0 24 24"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth="2.2"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          className="w-full h-full"
                          aria-hidden="true"
                        >
                          <path d="M21 12a8 8 0 0 1-11.6 7.1L4 20.5l1.4-5A8 8 0 1 1 21 12z" />
                        </svg>
                      </span>
                      <div className="min-w-0">
                        <b className="block text-[15px] leading-[1.25]">{item.title || host}</b>
                        <small className="block text-[12px] text-[#567777] dark:text-[#9FC0C0] truncate">
                          {host}
                        </small>
                      </div>
                      <i className="ml-auto not-italic text-[18px] leading-none opacity-80" aria-hidden="true">
                        ↗
                      </i>
                    </motion.a>
                  );
                })}
              </div>
            </section>
          )}
        </motion.div>

        {/* Right side: Login Card (order 1 on mobile, order 2 on desktop) */}
        <motion.section
          id="connexion"
          aria-labelledby="loginTitle"
          initial={{ opacity: 0, y: 16, scale: 0.99 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          transition={{ duration: 0.45, ease: EASE, delay: 0.1 }}
          className="order-1 md:order-2 bg-white dark:bg-[#032020] border border-[#D9EBEA] dark:border-[#0B3333] rounded-[26px] p-6 sm:p-[24px_22px_20px] shadow-[0_1px_2px_rgba(2,37,37,0.04),0_10px_28px_rgba(2,37,37,0.06)] dark:shadow-none flex flex-col gap-[15px] scroll-mt-4"
        >
          <span className="inline-flex items-center gap-1.5 text-[11px] font-bold tracking-[0.06em] uppercase text-[#137C7C] dark:text-[#19C7C8]">
            <Lock className="w-3 h-3" />
            <span>{t('Espace revendeurs', 'Reseller area')}</span>
          </span>

          <h2 id="loginTitle" className="text-[clamp(22px,3vw,27px)] leading-[1.12] tracking-[-0.02em] font-bold m-0">
            {t('Connexion revendeur', 'Reseller sign-in')}
          </h2>

          <p className="text-[14px] text-[#567777] dark:text-[#9FC0C0] m-0 leading-[1.45]">
            {t(
              'La vente de codes Netpass est réservée aux revendeurs agréés. Connectez-vous avec l’identifiant et le mot de passe reçus de Netpass.',
              'Selling Netpass codes is reserved to approved resellers. Sign in with the login and password Netpass gave you.'
            )}
          </p>

          <form onSubmit={handleSubmit} className="flex flex-col gap-[14px]" noValidate>
            <div className="flex flex-col gap-[7px]">
              <label htmlFor="login" className="text-[12.5px] font-semibold">
                {t('Identifiant', 'Login')}
              </label>
              <div className="flex items-center border-[1.5px] border-[#D9EBEA] dark:border-[#0B3333] rounded-[14px] bg-[#F0F8F8] dark:bg-[#041313] focus-within:border-[#137C7C] dark:focus-within:border-[#19C7C8] focus-within:ring-2 focus-within:ring-[#137C7C]/15 transition-all overflow-hidden">
                <input
                  id="login"
                  name="login"
                  value={login}
                  onChange={(e) => setLogin(e.target.value)}
                  autoComplete="username"
                  autoCapitalize="none"
                  autoCorrect="off"
                  spellCheck={false}
                  maxLength={40}
                  required
                  className="w-full min-w-0 bg-transparent px-[13px] py-[12px] text-[16px] font-semibold outline-none text-[#022525] dark:text-[#E9F9F8]"
                />
              </div>
            </div>

            <div className="flex flex-col gap-[7px]">
              <label htmlFor="password" className="text-[12.5px] font-semibold">
                {t('Mot de passe', 'Password')}
              </label>
              <div className="flex items-center border-[1.5px] border-[#D9EBEA] dark:border-[#0B3333] rounded-[14px] bg-[#F0F8F8] dark:bg-[#041313] focus-within:border-[#137C7C] dark:focus-within:border-[#19C7C8] focus-within:ring-2 focus-within:ring-[#137C7C]/15 transition-all overflow-hidden">
                <input
                  id="password"
                  name="password"
                  type={showPassword ? 'text' : 'password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  autoComplete="current-password"
                  autoCapitalize="none"
                  autoCorrect="off"
                  spellCheck={false}
                  maxLength={64}
                  placeholder="xxxx-xxxx-xxxx-xxxx"
                  required
                  className="w-full min-w-0 bg-transparent px-[13px] py-[12px] text-[16px] font-semibold outline-none text-[#022525] dark:text-[#E9F9F8] placeholder:text-[#567777] dark:placeholder:text-[#9FC0C0] placeholder:font-medium placeholder:opacity-60"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  className="flex-none px-[13px] min-h-[44px] text-[12.5px] font-semibold text-[#137C7C] dark:text-[#19C7C8] cursor-pointer hover:opacity-80 transition-opacity"
                >
                  {showPassword ? t('Masquer', 'Hide') : t('Afficher', 'Show')}
                </button>
              </div>
            </div>

            <AnimatePresence initial={false}>
              {error && (
                <motion.div
                  initial={{ opacity: 0, height: 0, y: -4 }}
                  animate={{ opacity: 1, height: 'auto', y: 0 }}
                  exit={{ opacity: 0, height: 0, y: -4 }}
                  transition={{ duration: 0.2, ease: EASE }}
                  role="alert"
                  className="text-[13px] text-[#D92D20] dark:text-[#FF6B6B] bg-[#D92D20]/10 border border-[#D92D20]/20 rounded-[12px] px-3 py-2.5 overflow-hidden"
                >
                  {error}
                </motion.div>
              )}
            </AnimatePresence>

            <motion.button
              whileHover={{ y: -1 }}
              whileTap={{ scale: 0.985 }}
              transition={{ duration: 0.14 }}
              type="submit"
              disabled={submitting}
              className="bg-gradient-to-br from-[#039999] to-[#0F6D6D] text-white rounded-[15px] min-h-[50px] p-[15px] text-[15.5px] font-bold flex items-center justify-center gap-2 shadow-[0_10px_24px_rgba(15,109,109,0.3)] hover:brightness-105 transition-[filter] cursor-pointer disabled:opacity-60 disabled:pointer-events-none"
            >
              {submitting && (
                <span className="w-4 h-4 border-2 border-white/45 border-t-white rounded-full animate-spin" />
              )}
              <span>{t('Se connecter', 'Sign in')}</span>
            </motion.button>
          </form>
        </motion.section>
      </main>

      {/* Footer */}
      <footer className="relative z-10 w-full max-w-[1080px] mx-auto flex flex-wrap items-center justify-between gap-2.5 text-[12px] text-[#567777] dark:text-[#9FC0C0] py-3.5">
        <span>© Netpass</span>
        <div className="flex items-center gap-3">
          <span>{t('Votre pass internet. En Mobile Money.', 'Your internet pass. With Mobile Money.')}</span>
          <button
            type="button"
            onClick={onToggleLang}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full border border-[#D9EBEA] dark:border-[#0B3333] bg-white/60 dark:bg-[#032020]/70 text-[#022525] dark:text-[#E9F9F8] font-semibold cursor-pointer hover:border-[#137C7C] transition-colors"
            title={t('Changer de langue', 'Switch language')}
          >
            <Globe className="w-3 h-3 text-[#137C7C] dark:text-[#19C7C8]" />
            <span>{lang.toUpperCase()}</span>
          </button>
        </div>
      </footer>
    </div>
  );
}
