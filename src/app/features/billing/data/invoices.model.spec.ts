import { convertToParamMap } from '@angular/router';

import { INVOICE_ROWS, invoiceFixture } from './invoices.fixtures';
import {
  canCollect,
  displayStatus,
  effectiveQuery,
  hasBarFilters,
  invoiceLink,
  isUuid,
  NO_FILTERS,
  parseFilters,
  toQuery,
} from './invoices.model';

const UUID = '7c1e0000-0000-4000-8000-000000000001';

describe('invoices.model (fiche 33, Route & API)', () => {
  it('parseFilters lit ?statut=, ?q=, ?depuis=, ?patient= ; une valeur inconnue vaut « toutes »', () => {
    expect(
      parseFilters(
        convertToParamMap({ statut: 'late', q: ' F-2026 ', depuis: '2026-10', patient: UUID }),
      ),
    ).toEqual({ status: 'late', q: 'F-2026', from: '2026-10', patientId: UUID });
    expect(
      parseFilters(convertToParamMap({ statut: 'partial', q: 'F', depuis: '2026-13' })),
    ).toEqual(NO_FILTERS);
  });

  it('toQuery : draft, due, paid → status ; late → overdue=true ; credit → kind=credit_note', () => {
    expect(toQuery({ ...NO_FILTERS, status: 'draft' })).toEqual({ status: 'draft' });
    expect(toQuery({ ...NO_FILTERS, status: 'due' })).toEqual({ status: 'due' });
    expect(toQuery({ ...NO_FILTERS, status: 'paid' })).toEqual({ status: 'paid' });
    expect(toQuery({ ...NO_FILTERS, status: 'late' })).toEqual({ overdue: true });
    expect(toQuery({ ...NO_FILTERS, status: 'credit' })).toEqual({ kind: 'credit_note' });
    expect(toQuery(NO_FILTERS)).toEqual({});
  });

  it('toQuery : ?depuis= → from (premier jour du mois), ?q= → q, ?patient= → patientId sans q', () => {
    expect(toQuery({ ...NO_FILTERS, from: '2026-10', q: 'marie' })).toEqual({
      from: '2026-10-01',
      q: 'marie',
    });
    expect(toQuery({ ...NO_FILTERS, patientId: UUID, q: 'marie', status: 'late' })).toEqual({
      patientId: UUID,
      overdue: true,
    });
  });

  it('effectiveQuery : deux caractères au moins, cent au plus', () => {
    expect(effectiveQuery(' a ')).toBe('');
    expect(effectiveQuery('ab')).toBe('ab');
    expect(effectiveQuery('x'.repeat(120))).toHaveLength(100);
  });

  it('hasBarFilters : statut, recherche ou période ; le patient seul n’en est pas un', () => {
    expect(hasBarFilters({ ...NO_FILTERS, patientId: UUID })).toBe(false);
    expect(hasBarFilters({ ...NO_FILTERS, from: '2026-10' })).toBe(true);
  });

  it('isUuid : la forme d’un identifiant de patient', () => {
    expect(isUuid(UUID)).toBe(true);
    expect(isUuid('7c1e')).toBe(false);
  });

  it('displayStatus : les sept statuts, lus dans kind, status et overdue', () => {
    expect(INVOICE_ROWS.map(displayStatus)).toEqual([
      'draft',
      'draft',
      'due',
      'paid',
      'paid',
      'partial',
      'paid',
      'credit',
      'late',
      'void',
    ]);
    // Un retard l'emporte sur « Payée en partie » ; jamais sur un brouillon, un avoir ou une annulée.
    expect(displayStatus({ kind: 'invoice', status: 'partial', overdue: true })).toBe('late');
    expect(displayStatus({ kind: 'invoice', status: 'void', overdue: true })).toBe('void');
  });

  it('canCollect : facture émise dont le reste dû servi est positif (jamais un brouillon)', () => {
    expect(INVOICE_ROWS.filter(canCollect).map((i) => i.id)).toEqual(['i147', 'i144', 'i139']);
  });

  it('invoiceLink : l’éditeur pour un brouillon, la facture par son numéro sinon', () => {
    expect(invoiceLink(INVOICE_ROWS[0])).toEqual(['/facturation', 'brouillons', 'd1']);
    expect(invoiceLink(invoiceFixture())).toEqual(['/facturation', 'F-2026-0147']);
  });
});
