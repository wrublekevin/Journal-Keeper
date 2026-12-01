// Stroke icons, drawn to match the mockup.

export const MenuIcon = () => (
  <svg width="22" height="22" viewBox="0 0 22 22" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
    <line x1="3" y1="6" x2="19" y2="6" /><line x1="3" y1="11" x2="19" y2="11" /><line x1="3" y1="16" x2="19" y2="16" />
  </svg>
);

export const CloseIcon = ({ size = 14 }: { size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 14 14" stroke="currentColor" strokeWidth="1.4" aria-hidden="true">
    <line x1="2" y1="2" x2="12" y2="12" /><line x1="12" y1="2" x2="2" y2="12" />
  </svg>
);

export const LockIcon = ({ size = 16, color = "currentColor" }: { size?: number; color?: string }) => (
  <svg width={size} height={size} viewBox="0 0 16 16" fill="none" stroke={color} strokeWidth="1.4" aria-hidden="true">
    <rect x="3" y="7" width="10" height="7" rx="1" /><path d="M5 7V5a3 3 0 0 1 6 0v2" />
  </svg>
);

export const ChevronLeft = ({ h = 16 }: { h?: number }) => (
  <svg width={h * 0.6} height={h} viewBox="0 0 10 16" fill="none" stroke="currentColor" strokeWidth="1.4" aria-hidden="true">
    <polyline points="8,2 2,8 8,14" />
  </svg>
);

export const ChevronRight = ({ h = 16 }: { h?: number }) => (
  <svg width={h * 0.6} height={h} viewBox="0 0 10 16" fill="none" stroke="currentColor" strokeWidth="1.4" aria-hidden="true">
    <polyline points="2,2 8,8 2,14" />
  </svg>
);

export const ArrowRight = () => (
  <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true">
    <line x1="2" y1="8" x2="14" y2="8" /><polyline points="9,3 14,8 9,13" />
  </svg>
);
