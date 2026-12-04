import { useSettings } from '../../lib/settings';

export function LanguageToggle() {
  const { language, update } = useSettings();
  return (
    <div className="inline-flex rounded-full bg-white p-1 ring-1 ring-line" role="group" aria-label="Language">
      {(['kn', 'en'] as const).map((l) => (
        <button key={l} onClick={() => void update({ language: l })} aria-pressed={language === l}
          className={`min-h-9 rounded-full px-4 text-sm font-semibold ${language === l ? 'bg-brand-700 text-white' : 'text-muted'}`}>
          {l === 'kn' ? 'ಕನ್ನಡ' : 'English'}
        </button>
      ))}
    </div>
  );
}
