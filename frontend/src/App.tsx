import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { AgentLogPanel } from './components/AgentLogPanel';
import { ErrorBoundary } from './components/ErrorBoundary';
import { FleetSidebar } from './components/FleetSidebar';
import { MapCanvas } from './components/MapCanvas';
import { StatusBar } from './components/StatusBar';
import { useLiveData } from './hooks/useLiveData';
import './i18n';

export default function App(): JSX.Element {
  const { t } = useTranslation();
  const { state, send } = useLiveData();

  // Listen for the StatusBar's "add demo zone" custom event.
  useEffect(() => {
    const handler = (e: Event) => {
      const detail = (e as CustomEvent).detail;
      send(detail);
    };
    window.addEventListener('kisandrone:add-zone', handler);
    return () => window.removeEventListener('kisandrone:add-zone', handler);
  }, [send]);

  return (
    <div className="app">
      <StatusBar
        connection={state.connection}
        droneCount={Object.keys(state.drones).length}
        onTriggerConflict={() => send({ type: 'trigger_test_conflict' })}
      />
      <div className="main">
        <section className="panel" aria-label={t('panels.fleet')}>
          <div className="panel__header">{t('panels.fleet')}</div>
          <ErrorBoundary label="Fleet sidebar">
            <FleetSidebar
              drones={state.drones}
              missions={state.missions}
              decisions={state.decisions}
            />
          </ErrorBoundary>
        </section>
        <section className="panel" aria-label={t('panels.map')}>
          <div className="panel__header">
            {t('panels.map')}
            <small style={{ fontWeight: 400, textTransform: 'none' }}>
              server-authoritative • 60fps client interpolation
            </small>
          </div>
          <ErrorBoundary label="Map">
            <MapCanvas
              drones={state.drones}
              missions={state.missions}
              zones={state.zones}
              bounds={state.bounds}
            />
          </ErrorBoundary>
        </section>
        <section className="panel" aria-label={t('panels.agent_log')}>
          <div className="panel__header">{t('panels.agent_log')}</div>
          <ErrorBoundary label="Agent log">
            <AgentLogPanel decisions={state.decisions} />
          </ErrorBoundary>
        </section>
      </div>
    </div>
  );
}
