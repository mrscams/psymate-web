import { LOCALE_ID } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { totalsFixture } from '../../data/payments.fixtures';
import { parsePeriod, PaymentTotals } from '../../data/payments.model';
import { PaymentsSummaryComponent } from './payments-summary.component';

const TODAY = new Date(2026, 10, 29);
const squash = (text: string | null | undefined) => (text ?? '').replace(/[\s  ]+/g, ' ').trim();

function render(totals: PaymentTotals = totalsFixture(), period = '2026-11') {
  TestBed.configureTestingModule({ providers: [{ provide: LOCALE_ID, useValue: 'fr' }] });
  const fixture = TestBed.createComponent(PaymentsSummaryComponent);
  fixture.componentRef.setInput('totals', totals);
  fixture.componentRef.setInput('period', parsePeriod(period, TODAY));
  fixture.detectChanges();
  return fixture.nativeElement as HTMLElement;
}

describe('PaymentsSummaryComponent (résumé, fiche 37)', () => {
  it('Encaissé en {période} : montant, nombre de paiements, remboursements déduits — tout de totals', () => {
    const el = render();
    expect(squash(el.querySelector('.lbl')?.textContent)).toBe('Encaissé en novembre 2026');
    expect(squash(el.querySelector('.val')?.textContent)).toBe('2 340,00 €');
    expect(squash(el.querySelector('.ctx')?.textContent)).toBe(
      '39 paiements · , 1 remboursement déduit',
    );
  });

  it('répartition : une ligne par mode de byMode, dans l’ordre du serveur ; barre décorative proportionnelle', () => {
    const el = render();
    const rows = [...el.querySelectorAll('ul.bars > li')];
    expect(rows.map((li) => squash(li.querySelector('.mode')?.textContent))).toEqual([
      'Virement,',
      'Chèque,',
      'Espèces,',
      'Carte,',
    ]);
    expect(rows.map((li) => squash(li.querySelector('.num')?.textContent))).toEqual([
      '1 080,00 €',
      '660,00 €',
      '420,00 €',
      '180,00 €',
    ]);
    const tracks = rows.map((li) => li.querySelector<HTMLElement>('.track')!);
    expect(tracks.every((t) => t.getAttribute('aria-hidden') === 'true')).toBe(true);
    expect(tracks.map((t) => t.querySelector<HTMLElement>('i')!.style.inlineSize)).toEqual([
      '100%',
      '61%',
      '39%',
      '17%',
    ]);
  });

  it('année : libellé de la période ; « Autre » sans icône ; plusieurs remboursements', () => {
    const el = render(
      totalsFixture({
        amount: 2418000,
        paymentCount: 403,
        refundCount: 3,
        byMode: [
          { mode: 'transfer', amount: 1104000 },
          { mode: 'other', amount: 12000 },
        ],
      }),
      '2026',
    );
    expect(squash(el.querySelector('.lbl')?.textContent)).toBe('Encaissé en 2026');
    expect(squash(el.querySelector('.ctx')?.textContent)).toContain('3 remboursements déduits');
    const other = el.querySelectorAll('ul.bars > li')[1];
    expect(other.querySelector('pm-mode-icon')).toBeNull();
    expect(other.querySelector('.noicon')).not.toBeNull();
  });

  it('trimestre : « Encaissé en 4ᵉ trimestre 2026 »', () => {
    const quarter = render(totalsFixture(), '2026-T4');
    expect(squash(quarter.querySelector('.lbl')?.textContent)).toBe(
      'Encaissé en 4ᵉ trimestre 2026',
    );
  });

  it('période vide : 0,00 €, « 0 paiement », pas de répartition (carte solo)', () => {
    const el = render({ amount: 0, paymentCount: 0, refundCount: 0, byMode: [] }, '2026-08');
    expect(squash(el.querySelector('.lbl')?.textContent)).toBe('Encaissé en août 2026');
    expect(squash(el.querySelector('.val')?.textContent)).toBe('0,00 €');
    expect(squash(el.querySelector('.ctx')?.textContent)).toBe('0 paiement');
    expect(el.querySelector('ul.bars')).toBeNull();
    expect(el.querySelector('.sum.solo')).not.toBeNull();
  });
});
