import { useState } from 'react';

const ACADEMY_LOGO_PATH = '/assets/aistudio/WhatsApp_Image_2026-11-09_at_4.51.43_PM__1__82548d8d.jpeg';

interface AcademyLogoProps {
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}

export function AcademyLogo({ size = 'md', className = '' }: AcademyLogoProps) {
  const [failed, setFailed] = useState(false);

  const dimensionClass =
    size === 'sm' ? 'h-10 w-10' : size === 'lg' ? 'h-20 w-20' : 'h-14 w-14';

  if (failed) {
    return (
      <div
        className={`${dimensionClass} ${className} flex items-center justify-center rounded-full bg-white border border-slate-200 text-navy-900 shrink-0`}
        aria-label="Kadalarasan Silambam Sports & Martial Arts Academy Emblem"
      >
        <svg viewBox="0 0 64 64" className="h-3/4 w-3/4" fill="none" aria-hidden="true">
          <circle cx="32" cy="32" r="28" stroke="#0B1F3A" strokeWidth="2.5" />
          <path
            d="M18 46L46 18M46 46L18 18"
            stroke="#0B1F3A"
            strokeWidth="3.5"
            strokeLinecap="round"
          />
          <path
            d="M32 12L46 20V33C46 42 39 49 32 52C25 49 18 42 18 33V20L32 12Z"
            stroke="#1B3F70"
            strokeWidth="2"
          />
        </svg>
      </div>
    );
  }

  return (
    <img
      src={ACADEMY_LOGO_PATH}
      alt="Kadalarasan Silambam Sports & Martial Arts Academy Logo"
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={`${dimensionClass} ${className} rounded-full object-contain bg-white border border-slate-200 shrink-0`}
    />
  );
}
