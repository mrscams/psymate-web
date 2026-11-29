import { LOCALE_ID } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';

import { failed, Loadable, loaded, loading } from '../../../../shared/util';
import { BillingSummary } from '../../data/billing-summary.model';
import { summaryFixture } from '../../data/invoices.fixtures';
import { BillingKpisComponent } from './billing-kpis.component';

function render(summary: Loadable<BillingSummary>) {
  TestBed.configureTestingModule({
    providers: [provideRouter([]), { provide: LOCALE_ID, useValue: 'fr' }],
  });
  const fixture = TestBed.createComponent(BillingKpisComponent);
  fixture.componentRef.setInput('summary', summary);
  fixture.detectChanges();
  const el = fixture.nativeElement as HTMLElement;
  const text = (node: Element | null) => node?.textContent?.replace(/[ \n\t]+/g, ' ').trim();
  return { fixture, el, text };
}

describe('BillingKpisComponent (fiche 33, bandeau de chiffres)', () => {
  it('chargement : son propre squelette', () => {
    const { el } = render(loading());
    expect(el.querySelector('pm-state [aria-busy="true"]')).not.toBeNull();
    expect(el.querySelector('.kpis')).toBeNull();
  });

  it('erreur : « Les chiffres n’ont pas pu être chargés » et « Réessayer », qui ne relit que lui', () => {
    const { fixture, el } = render(failed({ status: 500, code: 'INTERNAL_ERROR' }));
    const retry = vi.fn();
    fixture.componentInstance.retry.subscribe(retry);
    const alert = el.querySelector('pm-state [role="alert"]');
    expect(alert?.textContent).toContain("Les chiffres n'ont pas pu être chargés");
    expect(alert?.textContent).toContain('Vérifiez votre connexion, puis réessayez.');
    el.querySelector<HTMLButtonElement>('pm-state button')!.click();
    expect(retry).toHaveBeenCalledTimes(1);
  });

  it('relecture en échec avec des chiffres affichés : ils restent, sous un bandeau avec « Réessayer »', () => {
    const { fixture, el } = render(
      failed({ status: 500, code: 'INTERNAL_ERROR' }, loaded(summaryFixture())),
    );
    const retry = vi.fn();
    fixture.componentInstance.retry.subscribe(retry);
    const banner = el.querySelector('pm-status-banner [role="status"]');
    expect(banner?.textContent).toContain("Les chiffres n'ont pas pu être chargés");
    expect(el.querySelectorAll('.kpi')).toHaveLength(4);
    banner!.querySelector('button')!.click();
    expect(retry).toHaveBeenCalledTimes(1);
  });

  it('chiffres à jour : aucun bandeau', () => {
    expect(render(loaded(summaryFixture())).el.querySelector('pm-status-banner')).toBeNull();
  });

  it('les quatre chiffres de GET /api/billing/summary, tels quels (aucun calcul)', () => {
    const { el, text } = render(loaded(summaryFixture()));
    const cells = [...el.querySelectorAll('.kpi')].map((kpi) => ({
      label: text(kpi.querySelector('dt .wide') ?? kpi.querySelector('dt')),
      value: text(kpi.querySelector('.val')),
      context: text(kpi.querySelector('.ctx')),
    }));
    expect(cells).toEqual([
      { label: 'Encaissé en novembre', value: '2 340,00 €', context: '39 paiements' },
      { label: 'À encaisser', value: '420,00 €', context: '6 factures émises' },
      {
        label: 'Dont en retard',
        value: '180,00 €',
        context: '3 factures · la plus ancienne : 34 jours',
      },
      { label: 'À facturer', value: '7 séances', context: '360,00 € · 1 sans tarif · Voir' },
    ]);
    expect(el.querySelector('a')?.getAttribute('href')).toBe('/facturation/a-facturer');
  });

  it('sans retard ni séance sans tarif : ni ancienneté ni « sans tarif »', () => {
    const { el, text } = render(
      loaded(
        summaryFixture({
          overdue: 0,
          overdueCount: 0,
          oldestOverdueDays: null,
          billableWithoutRate: 0,
        }),
      ),
    );
    const kpis = el.querySelectorAll('.kpi');
    expect(text(kpis[2].querySelector('.ctx'))).toBe('aucune facture');
    expect(text(kpis[3].querySelector('.ctx'))).toBe('360,00 € · Voir');
    // Mobile : pas de « dont … en retard » sans retard.
    expect(kpis[1].querySelector('.ctx.narrow')).toBeNull();
  });

  it('version sous 600 px : « Encaissé en nov. » et « dont … en retard »', () => {
    const { el, text } = render(loaded(summaryFixture()));
    expect(text(el.querySelector('.kpi dt .narrow'))).toBe('Encaissé en nov.');
    expect(text(el.querySelectorAll('.kpi')[1].querySelector('.ctx.narrow'))).toBe(
      'dont 180,00 € en retard',
    );
  });
});
