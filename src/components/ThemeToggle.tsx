import { Moon, Sun } from 'lucide-react';

interface ThemeToggleProps {
  theme: 'light' | 'dark';
  onToggle: () => void;
}

export function ThemeToggle({ theme, onToggle }: ThemeToggleProps) {
  return (
    <button
      type="button"
      onClick={onToggle}
      aria-label={theme === 'dark' ? 'Chuyển sang giao diện sáng' : 'Chuyển sang giao diện tối'}
      title={theme === 'dark' ? 'Giao diện sáng' : 'Giao diện tối'}
      className="celestial-toggle-btn"
    >
      <span className="ct-sky" aria-hidden="true" />
      <span className="ct-stars" aria-hidden="true">
        <span className="ct-star s1" />
        <span className="ct-star s2" />
        <span className="ct-star s3" />
      </span>
      <span className="ct-orb" aria-hidden="true">
        <Sun className="ct-sun w-3.5 h-3.5" strokeWidth={2.2} />
        <Moon className="ct-moon w-3.5 h-3.5 fill-current" strokeWidth={1.8} />
      </span>
    </button>
  );
}
