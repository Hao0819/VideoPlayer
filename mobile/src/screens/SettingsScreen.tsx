import React from 'react';
import { ScreenScaffold } from '../components/ScreenScaffold';

export function SettingsScreen() {
  return (
    <ScreenScaffold
      title="10 Settings"
      description="Security, playback, storage, about."
      todo={[
        'Security: biometric lock, app passcode, private folders',
        'Playback: default decoder, remember speed, subtitle style',
        'Storage: usage stats, export back to gallery, clear cache',
        'About: version, VLC LGPL attribution (required before release)',
        'Prominent warning: uninstalling the app deletes everything in private storage',
      ]}
    />
  );
}
