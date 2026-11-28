import React, { useId } from 'react';

/**
 * CrisisGrid mark: a response pulse crossing a grid of nodes (districts and
 * teams), ending in an amber alert node. Built in SVG so it stays sharp at any size.
 */
export function LogoMark({ size = 32, className }: { size?: number; className?: string }) {
  const id = useId().replace(/:/g, '');
  return (
    <svg viewBox="0 0 40 40" width={size} height={size} className={className} aria-hidden focusable="false">
      <defs>
        <linearGradient id={`cg-bg-${id}`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#2b72db" />
          <stop offset="1" stopColor="#123f86" />
        </linearGradient>
      </defs>
      <rect width="40" height="40" rx="10" fill={`url(#cg-bg-${id})`} />
      <g fill="#ffffff" opacity="0.38">
        <circle cx="11" cy="10.5" r="1.9" />
        <circle cx="20" cy="10.5" r="1.9" />
        <circle cx="29" cy="10.5" r="1.9" />
        <circle cx="11" cy="29.5" r="1.9" />
        <circle cx="20" cy="29.5" r="1.9" />
        <circle cx="29" cy="29.5" r="1.9" />
      </g>
      <path
        d="M5.5 20h6.5l3-6.5 5 13 3.2-6.5h4.3"
        fill="none"
        stroke="#ffffff"
        strokeWidth="2.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle cx="31.5" cy="20" r="3.4" fill="#f59f0a" stroke="#ffffff" strokeWidth="1.6" />
    </svg>
  );
}

export function Logo({ size = 30, inverted = false, className }: { size?: number; inverted?: boolean; className?: string }) {
  return (
    <span className={`inline-flex items-center gap-2 ${className ?? ''}`}>
      <LogoMark size={size} />
      <span className={`text-[1.05rem] font-bold tracking-tight ${inverted ? 'text-white' : 'text-ink'}`}>
        Crisis<span className={inverted ? 'text-[#8fb8ff]' : 'text-accent'}>Grid</span>
      </span>
    </span>
  );
}
