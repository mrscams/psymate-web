import { LOCALE_ID } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';

import { INVOICE_ROWS, invoiceFixture } from '../../data/invoices.fixtures';
import { InvoiceSummary } from '../../data/invoices.model';
import { InvoiceTableComponent } from './invoice-table.component';

function render(rows: InvoiceSummary[] = INVOICE_ROWS, showPatient = true) {
  TestBed.configureTestingModule({
    providers: [provideRouter([]), { provide: LOCALE_ID, useValue: 'fr' }],
  });
  const fixture = TestBed.createComponent(InvoiceTableComponent);
  fixture.componentRef.setInput('rows', rows);
  fixture.componentRef.setInput('showPatient', showPatient);
  fixture.detectChanges();
  const el = fixture.nativeElement as HTMLElement;
  const rowsEl = () => [...el.querySelectorAll<HTMLTableRowElement>('tbody tr')];
  const cells = (index: number) =>
    [...rowsEl()[index].querySelectorAll('td')].map((td) =>
      td.textContent?.replace(/[ \n\t]+/g, ' ').trim(),
    );
  return { fixture, el, rows: rowsEl, cells };
}

/** Ouvre le menu « Plus » d'une ligne et rend les libellés de ses entrées. */
async function menu(
  el: HTMLElement,
  fixture: { detectChanges(): void; whenStable(): Promise<unknown> },
  index: number,
) {
  const trigger = el
    .querySelectorAll<HTMLButtonElement>('tbody tr')
    [index].querySelectorAll('button')[1];
  trigger.click();
  fixture.detectChanges();
  await fixture.whenStable();
  const panel = [...document.querySelectorAll('.mat-mdc-menu-panel')].at(-1)!;
  const items = [...panel.querySelectorAll('[mat-menu-item]')].map((item) =>
    item.textContent?.trim(),
  );
  document.querySelector<HTMLElement>('.cdk-overlay-backdrop')?.click();
  fixture.detectChanges();
  await fixture.whenStable();
  return items;
}

describe('InvoiceTableComponent (fiche 33, maquette facturation/01)', () => {
  afterEach(() => {
    document.querySelectorAll('.cdk-overlay-container').forEach((node) => node.remove());
  });

  it('vrai tableau, colonnes de la maquette ; l’ordre des lignes est celui reçu de l’API', () => {
    const { el, rows } = render([...INVOICE_ROWS].reverse());
    expect([...el.querySelectorAll('th')].map((th) => th.textContent?.trim())).toEqual([
      'Numéro',
      'Patient',
      'Émise le',
      'Objet',
      'Échéance',
      'Montant',
      'Reste dû',
      'Statut',
      'Actions',
    ]);
    expect(rows().map((tr) => tr.querySelector('a.row-link')?.textContent?.trim())).toEqual([
      'F-2026-0138',
      'F-2026-0139',
      'AV-2026-0003',
      'F-2026-0143',
      'F-2026-0144',
      'F-2026-0145',
      'F-2026-0146',
      'F-2026-0147',
      'Brouillon',
      'Brouillon',
    ]);
  });

  it('un brouillon n’affiche aucun numéro : « Brouillon », tirets pour les dates et le reste dû', () => {
    const { rows, cells } = render();
    expect(cells(0)).toEqual([
      'Brouillon',
      'NKNour K.',
      '—',
      '2 séances · 12 et 19 nov.',
      '—',
      '120,00 €',
      '—',
      'Brouillon',
      expect.any(String),
    ]);
    const link = rows()[0].querySelector('a.row-link')!;
    expect(link.getAttribute('aria-label')).toBe('Brouillon de Nour K.');
    expect(link.getAttribute('href')).toBe('/facturation/brouillons/d1');
  });

  it('chaque statut a son icône et son mot ; « En retard » en warning, jamais en danger', () => {
    const { rows } = render();
    const statuses = rows().map((tr) => tr.querySelector('pm-invoice-status'));
    expect(statuses.map((s) => s?.textContent?.trim())).toEqual([
      'Brouillon',
      'Brouillon',
      'À régler',
      'Payée',
      'Payée',
      'Payée en partie',
      'Payée',
      'Avoir',
      'En retard',
      'Annulée',
    ]);
    for (const status of statuses) {
      expect(status?.querySelector('svg[aria-hidden="true"]')).not.toBeNull();
    }
    // Chaque statut a sa classe ; la règle de « En retard » emploie les tokens warning, jamais danger
    // (styles du composant, injectés dans le document).
    expect(
      statuses.map((s) => [...(s?.querySelector('.st')?.classList ?? [])].sort().join(' ')),
    ).toEqual([
      'draft st',
      'draft st',
      'due st',
      'paid st',
      'paid st',
      'partial st',
      'paid st',
      'credit st',
      'late st',
      'st void',
    ]);
    // Feuille de style du composant de statut (celle qui porte `.st.late`).
    const css =
      [...document.querySelectorAll('style')]
        .map((node) => node.textContent ?? '')
        .find((text) => text.includes('.st.late')) ?? '';
    const lateRule = /\.st\.late\[[^\]]*\][^{]*\{([^}]*)\}/.exec(css)?.[1] ?? '';
    expect(lateRule).toContain('var(--warning-bg)');
    expect(lateRule).toContain('var(--warning)');
    expect(css).not.toMatch(/--danger/);
    // Complément lu avec le statut : « En retard, 4 jours ».
    expect(
      rows()[8]
        .querySelector('td.status')
        ?.textContent?.replace(/[ \n\t]+/g, ' ')
        .trim(),
    ).toBe('En retard , 4 jours');
  });

  it('payée : reste dû « 0,00 € » en secondaire, mode du dernier paiement ; « Reste dû » seul en gras', () => {
    const { rows, cells } = render();
    expect(cells(3)).toEqual([
      'F-2026-0146',
      'HRHélène R.',
      '19/11/2026',
      '1 séance · 19 nov.',
      '—',
      '60,00 €',
      '0,00 €',
      'Payée , virement',
      expect.any(String),
    ]);
    const balance = rows()[3].querySelectorAll('td.num')[1];
    expect(balance.classList).toContain('muted');
    expect(rows()[2].querySelectorAll('td.num')[1].classList).toContain('strong');
    expect(
      rows()[5]
        .querySelector('td.subject')
        ?.textContent?.replace(/[ \n\t]+/g, ' ')
        .trim(),
    ).toBe('4 séances · octobre');
  });

  it('une facture annulée reste dans la liste, numéro barré, avec le numéro de son avoir', () => {
    const { rows } = render();
    const voided = rows()[9];
    expect(voided.classList).toContain('void');
    expect(voided.querySelector('a.row-link')?.textContent?.trim()).toBe('F-2026-0138');
    expect(voided.querySelector('td.status')?.textContent).toContain('AV-2026-0003');
  });

  it('avoir : montant négatif écrit et lu « moins », objet « Avoir · annule F-… »', () => {
    const { rows } = render();
    const credit = rows()[7];
    const total = credit.querySelectorAll('td.num')[0];
    expect(total.querySelector('[aria-hidden="true"]')?.textContent).toBe('− 60,00 €');
    expect(total.querySelector('.sr-only')?.textContent).toBe('moins 60,00 €');
    expect(
      credit
        .querySelector('td.subject')
        ?.textContent?.replace(/[ \n\t]+/g, ' ')
        .trim(),
    ).toBe('Avoir · annule F-2026-0138');
  });

  it('« Encaisser » seulement si le reste dû est supérieur à zéro : lien vers la facture, panneau de paiement', () => {
    const { rows } = render();
    const collect = rows().map((tr) => tr.querySelector('a.btn')?.textContent?.trim() ?? null);
    expect(collect).toEqual([
      null,
      null,
      'Encaisser',
      null,
      null,
      'Encaisser',
      null,
      null,
      'Encaisser',
      null,
    ]);
    expect(rows()[5].querySelector('a.btn')?.getAttribute('href')).toBe(
      '/facturation/F-2026-0144?panneau=paiement',
    );
    // Télécharger le PDF sur chaque ligne, brouillon compris.
    expect(rows().every((tr) => tr.querySelector('button[title="Télécharger le PDF"]'))).toBe(true);
  });

  it('menus : brouillon (Dupliquer, Supprimer), émise (Envoyer, Dupliquer, Créer un avoir), avoir (Envoyer)', async () => {
    const { el, fixture } = render();
    expect(await menu(el, fixture, 0)).toEqual(['Dupliquer', 'Supprimer']);
    expect(await menu(el, fixture, 5)).toEqual([
      'Envoyer par e-mail',
      'Dupliquer',
      'Créer un avoir',
    ]);
    expect(await menu(el, fixture, 7)).toEqual(['Envoyer par e-mail']);
    expect(await menu(el, fixture, 9)).toEqual(['Envoyer par e-mail', 'Dupliquer']);
  });

  it('« Supprimer » n’existe sur aucune facture émise ; il émet le brouillon', async () => {
    const { el, fixture } = render();
    for (const index of [2, 3, 5, 7, 8, 9]) {
      expect(await menu(el, fixture, index)).not.toContain('Supprimer');
    }
    const remove = vi.fn();
    fixture.componentInstance.remove.subscribe(remove);
    el.querySelectorAll<HTMLButtonElement>('tbody tr')[1].querySelectorAll('button')[1].click();
    fixture.detectChanges();
    await fixture.whenStable();
    [
      ...[...document.querySelectorAll('.mat-mdc-menu-panel')]
        .at(-1)!
        .querySelectorAll<HTMLButtonElement>('[mat-menu-item]'),
    ]
      .find((item) => item.textContent?.trim() === 'Supprimer')!
      .click();
    expect(remove).toHaveBeenCalledWith(INVOICE_ROWS[1]);
  });

  it('liste d’un patient : pas de colonne Patient', () => {
    const { el, cells } = render(INVOICE_ROWS, false);
    expect([...el.querySelectorAll('th')].map((th) => th.textContent?.trim())).not.toContain(
      'Patient',
    );
    expect(cells(2)[0]).toBe('F-2026-0147');
    expect(cells(2)[1]).toBe('20/11/2026');
  });

  it('↑ ↓ passent d’une ligne à l’autre', () => {
    const { el, fixture } = render();
    document.body.appendChild(el);
    const links = [...el.querySelectorAll<HTMLAnchorElement>('table a.row-link')];
    fixture.componentInstance.focusFirst();
    expect(document.activeElement).toBe(links[0]);
    links[0].dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
    expect(document.activeElement).toBe(links[1]);
    links[1].dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp', bubbles: true }));
    expect(document.activeElement).toBe(links[0]);
    el.remove();
  });

  it('cartes sous 600 px : nom, numéro et date, montant ou « reste … », statut', () => {
    const { el } = render([INVOICE_ROWS[0], INVOICE_ROWS[5], invoiceFixture()]);
    const cards = [...el.querySelectorAll('.cards li')].map((li) =>
      li.textContent?.replace(/[ \n\t]+/g, ' ').trim(),
    );
    expect(cards[0]).toContain('2 séances · brouillon');
    // Nom accessible du lien de carte : le nom seul pour un brouillon, le nom et le numéro sinon.
    const cardLinks = [...el.querySelectorAll('.cards a.row-link')].map((a) =>
      a.textContent?.replace(/\s+/g, ' ').trim(),
    );
    expect(cardLinks).toEqual(['Nour K.', 'Léa M., F-2026-0144', 'Marie D., F-2026-0147']);
    expect(cards[1]).toContain('F-2026-0144 · 16/11');
    expect(cards[1]).toContain('reste 120,00 €');
    expect(cards[2]).toContain('60,00 €');
    expect(cards[2]).toContain('À régler');
  });
});
