import { useTranslation } from 'react-i18next';
import { toggleLang } from '../i18n';

export function LanguageToggle(): JSX.Element {
  const { t } = useTranslation();
  return (
    <button onClick={toggleLang} aria-label="Toggle language">
      {t('actions.language_toggle')}
    </button>
  );
}
