import { LOCALE_ID } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';

import { JOURNAL_ROWS } from '../../data/payments.fixtures';
import { JournalPayment } from '../../data/payments.model';
import { PaymentsTableComponent } from './payments-table.component';

const squash = (text: string | null | undefined) => (text ?? '').replace(/[\s  ]+/g, ' ').trim();

function render(rows: JournalPayment[] = JOURNAL_ROWS, total = 234000) {
  TestBed.configureTestingModule({
    providers: [provideRouter([]), { provide: LOCALE_ID, useValue: 'fr' }],
  });
  const fixture = TestBed.createComponent(PaymentsTableComponent);
  fixture.componentRef.setInput('rows', rows);
  fixture.componentRef.setInput('total', total);
  fixture.detectChanges();
  const el = fixture.nativeElement as HTMLElement;
  const rowsEl = () => [...el.querySelectorAll<HTMLTableRowElement>('tbody tr')];
  const cells = (index: number) =>
    [...rowsEl()[index].querySelectorAll('td')].map((td) => squash(td.textContent));
  return { fixture, el, rows: rowsEl, cells };
}

async function openMenu(
  el: HTMLElement,
  fixture: { detectChanges(): void; whenStable(): Promise<unknown> },
  index: number,
): Promise<HTMLElement[]> {
  el.querySelectorAll('tbody tr')[index].querySelectorAll<HTMLButtonElement>('button')[1].click();
  fixture.detectChanges();
  await fixture.whenStable();
  const panel = [...document.querySelectorAll('.mat-mdc-menu-panel')].at(-1)!;
  return [...panel.querySelectorAll<HTMLElement>('[mat-menu-item]')];
}

describe('PaymentsTableComponent (tableau du journal, fiche 37)', () => {
  it('colonnes de la maquette ; vrai tableau avec pied « Total de la période » de totals', () => {
    const { el, cells } = render();
    expect([...el.querySelectorAll('thead th')].map((th) => squash(th.textContent))).toEqual([
      'Reçu le',
      'Patient',
      'Facture',
      'Mode',
      'Référence',
      'Montant',
      'Actions',
    ]);
    expect(cells(1)).toEqual([
      '19/11/2026',
      'HRHélène R.',
      'F-2026-0146',
      'Virement',
      'VIR ROUSSEL H',
      '60,00 €',
      '',
    ]);
    // Le pied dit totals.amount, pas la somme des lignes affichées (5 lignes ici).
    const foot = el.querySelector('tfoot tr')!;
    expect(squash(foot.querySelector('th[scope="row"]')?.textContent)).toBe('Total de la période');
    expect(squash(foot.querySelector('td.num')?.textContent)).toBe('2 340,00 €');
  });

  it('le numéro de facture est un lien vers /facturation/:numero ; nom et référence en dir="auto"', () => {
    const { rows } = render();
    const link = rows()[0].querySelector('a')!;
    expect(link.getAttribute('href')).toBe('/facturation/F-2026-0145');
    expect(rows()[1].querySelector('.nm')?.getAttribute('dir')).toBe('auto');
    expect(rows()[1].querySelectorAll('td')[4].querySelector('span')?.getAttribute('dir')).toBe(
      'auto',
    );
  });

  it('partiel porte « partiel » ; un remboursement est négatif, lu « moins », rattaché à son avoir', () => {
    const { rows, cells } = render();
    expect(cells(2)[2]).toBe('F-2026-0144 · , partiel');
    const refund = rows()[4];
    expect(cells(4)[2]).toBe('AV-2026-0003 · , remboursement');
    expect(refund.querySelector('a')?.getAttribute('href')).toBe('/facturation/AV-2026-0003');
    const amount = refund.querySelector('td.num')!;
    expect(squash(amount.querySelector('[aria-hidden="true"]')?.textContent)).toBe('− 60,00 €');
    expect(squash(amount.querySelector('.sr-only')?.textContent)).toBe('moins 60,00 €');
  });

  it('un paiement annulé reste affiché, barré, avec « annulé » écrit et lu ; pas d’« Annuler » dans son menu', async () => {
    const { el, rows, cells, fixture } = render();
    const cancelled = rows()[3];
    expect(cancelled.classList).toContain('cancelled');
    expect(cancelled.querySelector('td.num')?.classList).toContain('void');
    expect(cancelled.querySelector('a')?.classList).toContain('void');
    expect(cells(3)[2]).toBe('F-2026-0143 · , annulé');
    // « partiel » et « annulé » ne se cumulent pas sur un paiement.
    const items = await openMenu(el, fixture, 3);
    expect(items.map((i) => squash(i.textContent))).toEqual(['Ouvrir la facture']);
  });

  it('actions : Télécharger le reçu, puis Ouvrir la facture et Annuler le paiement ; aucune ne crée de paiement', async () => {
    const { el, fixture } = render();
    const receipt = vi.fn();
    const cancel = vi.fn();
    fixture.componentInstance.receipt.subscribe(receipt);
    fixture.componentInstance.cancelPayment.subscribe(cancel);
    const first = el.querySelectorAll('tbody tr')[0];
    const download = first.querySelectorAll<HTMLButtonElement>('button')[0];
    expect(download.getAttribute('aria-label')).toBe(
      'Télécharger le reçu : F-2026-0145, 20/11/2026',
    );
    download.click();
    expect(receipt).toHaveBeenCalledWith(JOURNAL_ROWS[0]);
    const items = await openMenu(el, fixture, 0);
    expect(items.map((i) => squash(i.textContent))).toEqual([
      'Ouvrir la facture',
      'Annuler le paiement',
    ]);
    expect(items[0].getAttribute('href')).toBe('/facturation/F-2026-0145');
    items[1].click();
    expect(cancel).toHaveBeenCalledWith(JOURNAL_ROWS[0]);
    const all = [
      ...el.querySelectorAll('button, a'),
      ...document.querySelectorAll('[mat-menu-item]'),
    ];
    expect(
      all.some((node) => /Enregistrer|Nouveau paiement|Encaisser/.test(node.textContent ?? '')),
    ).toBe(false);
  });

  it('sous 600 px : une carte d’une ligne par paiement (date, patient, mode, montant) qui ouvre la facture', () => {
    const { el } = render();
    const cards = [...el.querySelectorAll('ul.cards > li')];
    expect(cards).toHaveLength(JOURNAL_ROWS.length);
    expect(squash(cards[0].querySelector('.mono')?.textContent)).toBe('20/11');
    expect(cards[0].querySelector('a')?.getAttribute('href')).toBe('/facturation/F-2026-0145');
    expect(squash(cards[3].querySelector('a .sr-only')?.textContent)).toBe(
      ', F-2026-0143 , annulé',
    );
  });
});
