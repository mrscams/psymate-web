import {
  BillableGroup,
  BillableList,
  BillablePatient,
  BillableSession,
  DismissedSession,
} from './billable.model';

/** Valeurs factices de la maquette facturation/02 (montants en centimes). */

export const HELENE: BillablePatient = {
  id: '11111111-0000-4000-8000-000000000001',
  displayName: 'Hélène R.',
  archived: false,
};
export const LEA: BillablePatient = {
  id: '11111111-0000-4000-8000-000000000002',
  displayName: 'Léa M.',
  archived: false,
};
export const CAMILLE: BillablePatient = {
  id: '11111111-0000-4000-8000-000000000003',
  displayName: 'Camille B.',
  archived: false,
};
export const SAMIR: BillablePatient = {
  id: '11111111-0000-4000-8000-000000000004',
  displayName: 'Samir B.',
  archived: true,
};

export function sessionFixture(overrides: Partial<BillableSession> = {}): BillableSession {
  return {
    sessionEntryId: 's-1',
    occurredOn: '2026-11-05',
    modality: 'video',
    durationMin: 50,
    serviceId: 'svc-1',
    serviceLabel: 'Séance',
    amount: 6000,
    rateSource: 'patient',
    ...overrides,
  };
}

export function groupFixture(overrides: Partial<BillableGroup> = {}): BillableGroup {
  return {
    patient: HELENE,
    rate: 6000,
    rateSource: 'patient',
    openDraftCount: 0,
    lastInvoice: null,
    sessions: [sessionFixture()],
    ...overrides,
  };
}

/** Hélène R. (2 séances, la seconde à 50,00 € fixés), Léa M. (3), Camille B. sans tarif. */
export function listFixture(overrides: Partial<BillableList> = {}): BillableList {
  return {
    groups: [
      groupFixture({
        patient: HELENE,
        rateSource: 'session',
        sessions: [
          sessionFixture({ sessionEntryId: 'h-1', occurredOn: '2026-11-05' }),
          sessionFixture({
            sessionEntryId: 'h-2',
            occurredOn: '2026-11-12',
            amount: 5000,
            rateSource: 'session',
          }),
        ],
      }),
      groupFixture({
        patient: LEA,
        lastInvoice: { number: 'F-2026-0144', issueDate: '2026-10-31' },
        sessions: [
          sessionFixture({
            sessionEntryId: 'l-1',
            occurredOn: '2026-11-02',
            modality: 'in_person',
          }),
          sessionFixture({
            sessionEntryId: 'l-2',
            occurredOn: '2026-11-09',
            modality: 'in_person',
          }),
          sessionFixture({
            sessionEntryId: 'l-3',
            occurredOn: '2026-11-16',
            modality: 'in_person',
          }),
        ],
      }),
      groupFixture({
        patient: CAMILLE,
        rate: null,
        rateSource: 'none',
        sessions: [
          sessionFixture({
            sessionEntryId: 'c-1',
            occurredOn: '2026-11-21',
            modality: 'in_person',
            durationMin: 75,
            serviceId: null,
            serviceLabel: null,
            amount: null,
            rateSource: 'none',
          }),
        ],
      }),
    ],
    dismissedCount: 2,
    ...overrides,
  };
}

export function dismissedFixture(overrides: Partial<DismissedSession> = {}): DismissedSession {
  return {
    ...sessionFixture({ sessionEntryId: 'd-1', occurredOn: '2026-11-13' }),
    patient: {
      id: '11111111-0000-4000-8000-000000000005',
      displayName: 'Théo M.',
      archived: false,
    },
    ...overrides,
  };
}
