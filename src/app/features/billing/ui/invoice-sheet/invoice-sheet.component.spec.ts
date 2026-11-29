import { TestBed } from '@angular/core/testing';

import { settingsFixture } from '../../data/billing-settings.fixtures';
import { draftFixture, sessionLine } from '../../data/invoice-draft.fixtures';
import { Invoice } from '../../data/invoice-draft.model';
import { InvoiceSheetComponent, issuerFromSettings } from './invoice-sheet.component';

const squash = (text: string | null | undefined) => (text ?? '').replace(/\s+/g, ' ').trim();
/** Textes des enfants d'un bloc (les espaces entre éléments ne sont pas gardés au rendu). */
const parts = (root: Element | null) =>
  [...(root?.children ?? [])].map((child) => squash(child.textContent));

function render(inputs: Partial<Record<keyof InvoiceSheetComponent, unknown>>) {
  const fixture = TestBed.createComponent(InvoiceSheetComponent);
  for (const [key, value] of Object.entries(inputs)) fixture.componentRef.setInput(key, value);
  fixture.detectChanges();
  const el = fixture.nativeElement as HTMLElement;
  return { fixture, el, paper: el.querySelector('.paper')! };
}

describe('InvoiceSheetComponent (feuille de facture, fiche 35)', () => {
  it('document français, de gauche à droite : lang="fr" dir="ltr" (rendu clair en sombre : e2e)', () => {
    const { paper } = render({ invoice: draftFixture() });
    expect(paper.getAttribute('lang')).toBe('fr');
    expect(paper.getAttribute('dir')).toBe('ltr');
  });

  it('brouillon : en-tête, « N° attribué à l’émission », destinataire, dates, lignes, total de l’API, mention, tampon', () => {
    const { el } = render({ invoice: draftFixture() });
    expect(parts(el.querySelector('.p-who'))).toEqual([
      'Claire Moreau',
      'Psychologue clinicienne',
      '12 rue des Lilas, 75011 Paris',
      'N° professionnel 759300000',
      'SIRET 000 000 000 00000',
    ]);
    expect(parts(el.querySelector('.p-title'))).toEqual(['Facture', "N° attribué à l'émission"]);
    expect(parts(el.querySelector('.p-to'))).toEqual([
      'Adressée à',
      'Nour Khalil',
      '8 avenue Parmentier',
      '75011 Paris',
    ]);
    expect(squash(el.querySelector('dl')?.textContent)).toBe(
      'Date22 novembre 2026Échéanceà réception',
    );
    expect(parts(el.querySelector('tbody tr'))).toEqual([
      '12/11/2026',
      'Séance de psychothérapie du 12/11/2026',
      '1',
      '60,00 €',
      '60,00 €',
    ]);
    expect(squash(el.querySelector('.p-tot')?.textContent)).toBe('Total120,00 €');
    expect([...el.querySelectorAll('.p-legal p')].map((p) => squash(p.textContent))).toEqual([
      'TVA non applicable, article 261-4-1° du Code général des impôts.',
      'Règlement par virement, chèque ou espèces.',
    ]);
    expect(squash(el.querySelector('.stamp')?.textContent)).toBe('Brouillon');
    expect(squash(el.querySelector('.p-foot')?.textContent)).toBe(
      'Claire Moreau · Psychologue clinicienne · claire.moreau@example.test · 01 00 00 00 00',
    );
  });

  it('montants : ceux de l’API, jamais recalculés (même incohérents)', () => {
    const invoice: Invoice = draftFixture({
      lines: [sessionLine(1, '2026-11-12', { quantity: 2, unitPrice: 6000, amount: 11111 })],
      total: 22222,
    });
    const { el } = render({ invoice });
    expect(parts(el.querySelector('tbody tr')).slice(2)).toEqual(['2', '60,00 €', '111,11 €']);
    expect(squash(el.querySelector('.p-tot')?.textContent)).toBe('Total222,22 €');
  });

  it('autre destinataire : « Pour : … » ; remise en montant négatif', () => {
    const invoice = draftFixture({
      recipient: {
        name: 'Karim Khalil',
        addressLines: '8 avenue Parmentier',
        patientName: 'Nour Khalil',
      },
      lines: [
        sessionLine(1, '2026-11-12'),
        {
          ...sessionLine(2, '2026-11-12'),
          occurredOn: null,
          sessionEntryId: null,
          serviceId: null,
          label: 'Remise',
          unitPrice: -1000,
          amount: -1000,
        },
      ],
      total: 5000,
    });
    const { el } = render({ invoice });
    expect(parts(el.querySelector('.p-to'))).toEqual([
      'Adressée à',
      'Karim Khalil',
      '8 avenue Parmentier',
      'Pour : Nour Khalil',
    ]);
    expect(parts(el.querySelectorAll('tbody tr')[1])).toEqual([
      '',
      'Remise',
      '1',
      '− 10,00 €',
      '− 10,00 €',
    ]);
  });

  it('régime assujetti : HT, TVA et TTC servis par l’API', () => {
    const base = draftFixture();
    const invoice = draftFixture({
      issuer: { ...base.issuer, vatMention: null, vatRateBp: 2000, vatNumber: 'FR00123456789' },
      subtotal: 12000,
      vat: 2400,
      total: 14400,
    });
    const { el } = render({ invoice });
    expect([...el.querySelectorAll('.p-tot > div')].map((d) => squash(d.textContent))).toEqual([
      'Total HT120,00 €',
      'TVA 20 %24,00 €',
      'Total TTC144,00 €',
    ]);
    expect(squash(el.querySelector('thead')?.textContent)).toContain('Montant HT');
  });

  it('émise : son numéro, sans tampon « Brouillon »', () => {
    const { el } = render({ invoice: draftFixture({ status: 'due', number: 'F-2026-0148' }) });
    expect(parts(el.querySelector('.p-title'))).toEqual(['Facture', 'N° F-2026-0148']);
    expect(el.querySelector('.stamp')).toBeNull();
  });

  it('éditeur vide : en-tête des réglages, date prévue, destinataire et lignes vides, sans total', () => {
    const { el } = render({
      issuer: issuerFromSettings(settingsFixture({ siret: '00000000000000' })),
      issueDate: '2026-11-22',
      dueTerm: 'on_receipt',
    });
    expect(squash(el.querySelector('.p-who b')?.textContent)).toBe('Claire Moreau');
    expect(parts(el.querySelector('.p-to'))).toEqual(['Adressée à', '—']);
    expect(squash(el.querySelector('dl')?.textContent)).toBe(
      'Date22 novembre 2026Échéanceà réception',
    );
    expect(squash(el.querySelector('tbody')?.textContent)).toBe('—');
    expect(el.querySelector('.p-tot')).toBeNull();
    expect(squash(el.querySelectorAll('.p-legal p')[1]?.textContent)).toBe(
      "Règlement par virement, chèque ou espèces, à l'ordre de Claire Moreau.",
    );
  });
});
