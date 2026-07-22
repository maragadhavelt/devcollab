import { useTranslation } from 'react-i18next';
import type { ClientMessage, ConnectionState } from '@kisandrone/shared';
import { LanguageToggle } from './LanguageToggle';

interface Props {
  connection: ConnectionState;
  droneCount: number;
  onTriggerConflict: () => void;
}

export function StatusBar({
  connection,
  droneCount,
  onTriggerConflict,
}: Props): JSX.Element {
  const { t } = useTranslation();
  return (
    <div className="topbar">
      <div className="topbar__title">
        <h1>{t('app.title')}</h1>
        <small>{t('app.subtitle')}</small>
      </div>
      <div className="topbar__spacer" />
      <div className="topbar__connection">
        <span className={`connection-dot ${connection}`} />
        <span>{t(`connection.${connection}`)}</span>
        <span style={{ marginLeft: 12 }}>{t('labels.drones', { count: droneCount })}</span>
      </div>
      <button
        onClick={onTriggerConflict}
        disabled={connection !== 'connected'}
        title="Nudge two drones onto a converging path so the agent visibly resolves it."
      >
        {t('actions.trigger_conflict')}
      </button>
      <LanguageToggle />
      <button
        onClick={() => {
          const msg: ClientMessage = {
            type: 'add_zone',
            name: 'Demo runtime zone',
            coordinates: [
              { lat: 9.94, lng: 78.14 },
              { lat: 9.96, lng: 78.14 },
              { lat: 9.96, lng: 78.16 },
              { lat: 9.94, lng: 78.16 },
            ],
          };
          // Reuse the live-data send channel via a custom event so this
          // component stays decoupled from the hook.
          window.dispatchEvent(new CustomEvent('kisandrone:add-zone', { detail: msg }));
        }}
        disabled={connection !== 'connected'}
        title="Add a demo no-fly zone at the map center — the agent will avoid it on the next tick."
      >
        + Demo Zone
      </button>
    </div>
  );
}
