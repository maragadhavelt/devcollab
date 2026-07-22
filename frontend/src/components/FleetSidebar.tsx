import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import type { AgentDecision, Drone, Mission } from '@kisandrone/shared';

interface Props {
  drones: Record<string, Drone>;
  missions: Record<string, Mission>;
  decisions: AgentDecision[];
}

export function FleetSidebar({ drones, missions, decisions }: Props): JSX.Element {
  const { t } = useTranslation();
  // Last decision per drone, for the "Last agent action" line on each card.
  const lastDecisionByDrone = useMemo(() => {
    const map = new Map<string, AgentDecision>();
    for (const d of decisions) {
      if (d.droneId && !map.has(d.droneId)) map.set(d.droneId, d);
    }
    return map;
  }, [decisions]);

  const list = Object.values(drones).sort((a, b) => a.id.localeCompare(b.id));

  return (
    <div className="fleet">
      {list.map((drone) => {
        const mission = drone.missionId ? missions[drone.missionId] : undefined;
        const lastDec = drone.id ? lastDecisionByDrone.get(drone.id) : undefined;
        const batteryClass =
          drone.batteryPct < 25 ? 'critical' : drone.batteryPct < 50 ? 'low' : '';
        return (
          <div className="fleet-card" key={drone.id}>
            <div className="fleet-card__head">
              <div className="fleet-card__name">
                {drone.name} <small>({drone.id})</small>
              </div>
              <span className={`status-badge ${drone.status}`}>
                {t(`status.${drone.status}`)}
              </span>
            </div>
            <div className="fleet-card__row">
              <span>{t('labels.battery')}</span>
              <div className="battery-bar">
                <div
                  className={`battery-bar__fill ${batteryClass}`}
                  style={{ width: `${drone.batteryPct}%` }}
                />
              </div>
              <span style={{ width: 36, textAlign: 'right' }}>
                {Math.round(drone.batteryPct)}%
              </span>
            </div>
            <div className="fleet-card__mission">
              {mission ? (
                <>
                  <strong>{t('labels.mission')}:</strong> {mission.label}
                  {drone.nextWaypointIndex != null && (
                    <span style={{ marginLeft: 6, color: 'var(--text-dim)' }}>
                      • wp {drone.nextWaypointIndex + 1}/{mission.waypoints.length}
                    </span>
                  )}
                </>
              ) : (
                <span style={{ color: 'var(--text-dim)' }}>—</span>
              )}
            </div>
            {lastDec && (
              <div className="fleet-card__last-decision">
                {t('labels.last_decision')}: {lastDec.reasoningText}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
