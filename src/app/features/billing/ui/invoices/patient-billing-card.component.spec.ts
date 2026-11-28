import { LOCALE_ID } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';

import { failed, Loadable, loaded, loading } from '../../../../shared/util';
import { PatientBilling } from '../../data/billing-summary.model';
import { patientBillingFixture } from '../../data/invoices.fixtures';
import { PatientBillingCardComponent } from './patient-billing-card.component';

function render(card: Loadable<PatientBilling>) {
  TestBed.configureTestingModule({
    providers: [provideRouter([]), { provide: LOCALE_ID, useValue: 'fr' }],
  });
  const fixture = TestBed.createComponent(PatientBillingCardComponent);
  fixture.componentRef.setInput('card', card);
  fixture.detectChanges();
  const el = fixture.nativeElement as HTMLElement;
  const text = (node: Element | null | undefined) =>
    node?.textContent?.replace(/[ \n\t]+/g, ' ').trim();
  const figures = () =>
    [...el.querySelectorAll('.kpi')].map((kpi) =>
      [...kpi.querySelectorAll('dt, dd')].map((node) => text(node)),
    );
  return { fixture, el, text, figures };
}

describe('PatientBillingCardComponent (fiche 38, carte du patient)', () => {
  it('chargement et erreur : chacun dans la carte, « Réessayer » émis', () => {
    expect(render(loading()).el.querySelector('pm-state [aria-busy="true"]')).not.toBeNull();
    TestBed.resetTestingModule();
    const { fixture, el } = render(failed({ status: 500, code: 'INTERNAL_ERROR' }));
    const retry = vi.fn();
    fixture.componentInstance.retry.subscribe(retry);
    expect(el.querySelector('pm-state [role="alert"]')?.textContent).toContain(
      "La carte du patient n'a pas pu être chargée",
    );
    el.querySelector<HTMLButtonElement>('pm-state button')!.click();
    expect(retry).toHaveBeenCalled();
  });

  it('relecture en échec avec une carte affichée : elle reste, sous un bandeau avec « Réessayer »', () => {
    const { fixture, el } = render(
      failed({ status: 500, code: 'INTERNAL_ERROR' }, loaded(patientBillingFixture())),
    );
    const retry = vi.fn();
    fixture.componentInstance.retry.subscribe(retry);
    const banner = el.querySelector('pm-status-banner [role="status"]');
    expect(banner?.textContent).toContain("La carte du patient n'a pas pu être chargée");
    expect(el.querySelector('section')?.getAttribute('aria-label')).toBe('Marie D.');
    banner!.querySelector('button')!.click();
    expect(retry).toHaveBeenCalledTimes(1);
    TestBed.resetTestingModule();
    expect(render(loaded(patientBillingFixture())).el.querySelector('pm-status-banner')).toBeNull();
  });

  it('région nommée par le patient ; destinataire ; liens vers la fiche et le dossier', () => {
    const { el, text } = render(loaded(patientBillingFixture()));
    const region = el.querySelector('section');
    expect(region?.getAttribute('aria-label')).toBe('Marie D.');
    expect(text(el.querySelector('.pcard-head .s'))).toBe(
      'Factures adressées à Marie Dubois, 14 rue Saint-Maur, 75011 Paris',
    );
    const links = [...el.querySelectorAll('.pcard-head a')].map((a) => [
      text(a),
      a.getAttribute('href'),
    ]);
    expect(links).toEqual([
      ['Modifier dans la fiche', '/patients/7c1e0000-0000-4000-8000-000000000001/fiche'],
      ['Ouvrir le dossier', '/patients/7c1e0000-0000-4000-8000-000000000001'],
    ]);
    expect(el.querySelector('.chip')).toBeNull();
  });

  it('trois chiffres de GET /api/patients/{id}/billing, en termes et valeurs, sans calcul', () => {
    const { figures } = render(loaded(patientBillingFixture()));
    expect(figures()).toEqual([
      ['Reste dû', '60,00 €', '1 facture à régler · échéance le 20/12/2026'],
      ['À facturer', '0 séance', 'tout est facturé'],
      ['Tarif de la séance', '60,00 €', 'repris de la fiche'],
    ]);
  });

  it('patient archivé : « Patient archivé » ; rien à régler ; séance à facturer (« Voir ») ; tarif par défaut', () => {
    const { el, text, figures } = render(
      loaded(
        patientBillingFixture({
          patient: { id: 'p', displayName: 'Samir B.', archived: true },
          balanceDue: 0,
          dueInvoiceCount: 0,
          nextDueOn: null,
          billableCount: 1,
          rateSource: 'service',
        }),
      ),
    );
    expect(text(el.querySelector('.chip'))).toBe('Patient archivé');
    expect(figures()).toEqual([
      ['Reste dû', '0,00 €', 'rien à régler'],
      ['À facturer', '1 séance', 'Voir'],
      ['Tarif de la séance', '60,00 €', 'tarif par défaut'],
    ]);
  });

  it('sans tarif (rateSource none) : un tiret, aucune origine', () => {
    const { figures } = render(loaded(patientBillingFixture({ rate: null, rateSource: 'none' })));
    expect(figures()[2]).toEqual(['Tarif de la séance', '—']);
  });
});
