import React, { useState } from 'react';

const BRAND_LOGO_URL = '/brand-logo.webp';

interface BrandLogoProps {
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}

export function BrandLogo({ size = 'md', className = '' }: BrandLogoProps) {
  const [failed, setFailed] = useState(false);

  const dims =
    size === 'lg'
      ? 'w-11 h-11 rounded-xl'
      : size === 'sm'
        ? 'w-8 h-8 rounded-lg'
        : 'w-9 h-9 rounded-xl';

  if (failed) {
    return (
      <div
        className={`${dims} bg-[#e02e3d] text-white flex items-center justify-center shrink-0 ${className}`}
        aria-hidden="true"
      >
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none">
          <rect x="3" y="5" width="8" height="6" rx="1.5" fill="currentColor" />
          <rect x="13" y="5" width="8" height="6" rx="1.5" fill="currentColor" fillOpacity="0.6" />
          <rect x="3" y="13" width="12" height="6" rx="1.5" fill="currentColor" fillOpacity="0.85" />
          <rect x="17" y="13" width="4" height="6" rx="1.5" fill="currentColor" />
        </svg>
      </div>
    );
  }

  return (
    <div
      className={`${dims} bg-white border border-[#ECECEF] overflow-hidden flex items-center justify-center shrink-0 ${className}`}
    >
      <img
        src={BRAND_LOGO_URL}
        alt="شعار مراسي بلس CRM"
        referrerPolicy="no-referrer"
        onError={() => setFailed(true)}
        className="w-full h-full object-contain p-1"
      />
    </div>
  );
}
