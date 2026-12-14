import React from 'react';
import { ScreenScaffold } from '../components/ScreenScaffold';
import { LanguageToggle } from '../components/LanguageToggle';
import { useI18n } from '../i18n/I18nProvider';

export function SettingsScreen() {
  const { t, tl } = useI18n();

  return (
    <ScreenScaffold
      title={t('settings.title')}
      description={t('settings.desc')}
      todo={tl('settings.todo')}>
      <LanguageToggle />
    </ScreenScaffold>
  );
}
