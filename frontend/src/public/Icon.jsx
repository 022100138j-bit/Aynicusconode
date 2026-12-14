const artwork = {
  'home': <><path d="m3 10 9-7 9 7v10a1 1 0 0 1-1 1h-5v-7H9v7H4a1 1 0 0 1-1-1Z" /></>,
  'calendar': <><rect x="3" y="5" width="18" height="16" rx="2" /><path d="M16 3v4M8 3v4M3 11h18" /></>,
  'grid': <><rect x="3" y="3" width="7" height="7" rx="1" /><rect x="14" y="3" width="7" height="7" rx="1" /><rect x="3" y="14" width="7" height="7" rx="1" /><rect x="14" y="14" width="7" height="7" rx="1" /></>,
  'users': <><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75" /><circle cx="9" cy="7" r="4" /></>,
  'user': <><circle cx="12" cy="7" r="4" /><path d="M4 21v-2a6 6 0 0 1 6-6h4a6 6 0 0 1 6 6v2Z" /></>,
  'heart': <><path d="M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1.1-1.1a5.5 5.5 0 0 0-7.8 7.8L12 21l8.8-8.6a5.5 5.5 0 0 0 0-7.8Z" /></>,
  'search': <><circle cx="10.5" cy="10.5" r="7.5" /><path d="m16 16 5 5" /></>,
  'pin': <><path d="M20 10c0 6-8 12-8 12S4 16 4 10a8 8 0 1 1 16 0Z" /><circle cx="12" cy="10" r="2.5" /></>,
  'plus': <><path d="M12 5v14M5 12h14" /></>,
  'arrow': <><path d="M4 12h16m-6-6 6 6-6 6" /></>,
  'external': <><path d="M15 3h6v6m0-6L10 14M11 3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-6" /></>,
  'edit': <><path d="m16 3 5 5-12 12-6 1 1-6Zm-2 2 5 5" /></>,
  'trash': <><path d="M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15M10 10v7M14 10v7" /></>,
  'eye': <><path d="M2 12s3-7 10-7 10 7 10 7-3 7-10 7S2 12 2 12Z" /><circle cx="12" cy="12" r="3" /></>,
  'message': <><path d="M21 11a9 9 0 0 1-9 9 10 10 0 0 1-4-.8L3 21l1.8-5A9 9 0 1 1 21 11Z" /></>,
  'settings': <><path d="m9 3-1 3-3 1v4l-2 1 2 2v3l3 1 1 3h6l1-3 3-1v-3l2-2-2-1V7l-3-1-1-3Z" /><circle cx="12" cy="12" r="3" /></>,
  'logout': <><path d="M9 3H3v18h6M9 12h12m-5-5 5 5-5 5" /></>,
  'shield': <><path d="m12 3 8 3v6c0 5-8 9-8 9s-8-4-8-9V6Z" /><path d="m8 12 3 3 5-6" /></>,
  'cloud': <><path d="M6 19a4 4 0 1 1 .5-8A6 6 0 0 1 18 9a5 5 0 0 1 0 10Z" /></>,
  'arrow-left': <><path d="M20 12H4m6-6-6 6 6 6" /></>,
  'thermometer': <><path d="M9 14.5V5a3 3 0 0 1 6 0v9.5a5 5 0 1 1-6 0Z" /><path d="M12 8v9" /><circle cx="12" cy="18" r="1" /></>,
  'drop': <><path d="M12 2S5 10 5 15a7 7 0 1 0 14 0C19 10 12 2 12 2Z" /></>,
  'wind': <><path d="M3 8h12a3 3 0 1 0-3-3M3 12h16a3 3 0 1 1-3 3M3 16h5a3 3 0 1 1-3 3" /></>,
  'chevron': <><path d="m6 9 6 6 6-6" /></>,
  'menu': <><path d="M3 6h18M3 12h18M3 18h18" /></>,
  'share': <><circle cx="18" cy="5" r="3" /><circle cx="6" cy="12" r="3" /><circle cx="18" cy="19" r="3" /><path d="m8.6 10.5 6.8-4M8.6 13.5l6.8 4" /></>,
  'flag': <><path d="M4 22V3m0 0c5-4 11 4 16 0v11c-5 4-11-4-16 0" /></>,
  'check': <><path d="m4 12 5 5L20 6" /></>,
  'mail': <><rect x="3" y="5" width="18" height="14" rx="2" /><path d="m3 6 9 7 9-7" /></>,
  'phone': <><path d="M5 3h4l2 5-3 2a15 15 0 0 0 6 6l2-3 5 2v4c0 3-4 3-8 1S4 13 3 8s-1-5 2-5Z" /></>,
  sun: <><circle cx="12" cy="12" r="4" /><path d="M12 2v2M12 20v2M2 12h2M20 12h2M5 5l1.5 1.5M17.5 17.5 19 19M5 19l1.5-1.5M17.5 6.5 19 5" /></>,
  moon: <path d="M21 13a9 9 0 0 1-10-10 9 9 0 1 0 10 10Z" />,
  fog: <path d="M6 14a4 4 0 1 1 .5-8A6 6 0 0 1 18 7a4 4 0 0 1 0 7M3 18h18M5 22h14" />,
  rain: <path d="M6 15a4 4 0 1 1 .5-8A6 6 0 0 1 18 6a4.5 4.5 0 0 1 0 9M8 18l-1 3M13 18l-1 3M18 18l-1 3" />,
  snow: <path d="M6 15a4 4 0 1 1 .5-8A6 6 0 0 1 18 6a4.5 4.5 0 0 1 0 9M7 19h2M8 18v2M12 22h2M13 21v2M17 19h2M18 18v2" />,
  storm: <path d="M6 15a4 4 0 1 1 .5-8A6 6 0 0 1 18 6a4.5 4.5 0 0 1 1 9M13 13l-4 6h5l-3 4" />,
};

export function Icon({ name, size = 20 }) {
  return (
    <svg className="icon" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {artwork[name] ?? artwork.grid}
    </svg>
  );
}
