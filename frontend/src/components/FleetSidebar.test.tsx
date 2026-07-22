import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { I18nextProvider } from 'react-i18next';
import i18n from '../i18n';
import { FleetSidebar } from './FleetSidebar';
import type { Drone, Mission } from '@kisandrone/shared';

const drone: Drone = {
  id: 'drone-1',
  name: 'Agni',
  nameTa: 'அக்னி',
  status: 'active',
  batteryPct: 72,
  position: { lat: 9.92, lng: 78.08 },
  heading: 45,
  missionId: 'm1',
  nextWaypointIndex: 1,
  lastUpdatedAt: Date.now(),
};

const mission: Mission = {
  id: 'm1',
  droneId: 'drone-1',
  waypoints: [
    { lat: 9.92, lng: 78.08 },
    { lat: 9.95, lng: 78.11 },
  ],
  status: 'in_progress',
  startedAt: Date.now(),
  completedAt: null,
  label: 'Test mission',
};

describe('FleetSidebar', () => {
  it('renders drone name and battery', () => {
    render(
      <I18nextProvider i18n={i18n}>
        <FleetSidebar drones={{ 'drone-1': drone }} missions={{ m1: mission }} decisions={[]} />
      </I18nextProvider>,
    );
    expect(screen.getByText(/Agni/)).toBeTruthy();
    expect(screen.getByText(/72%/)).toBeTruthy();
  });

  it('shows the active status badge in English', () => {
    render(
      <I18nextProvider i18n={i18n}>
        <FleetSidebar drones={{ 'drone-1': drone }} missions={{ m1: mission }} decisions={[]} />
      </I18nextProvider>,
    );
    expect(screen.getByText('Active')).toBeTruthy();
  });
});
