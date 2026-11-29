import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';

import { Invoice } from '../../data/invoice-draft.model';
import {
  creditFixture,
  paidFixture,
  partialFixture,
  paymentFixture,
  voidFixture,
} from '../../data/invoice.fixtures';
import { InvoiceRailComponent } from './invoice-rail.component';

const squash = (text: string | null | undefined) => (text ?? '').replace(/\s+/g, ' ').trim();

function render(invoice: Invoice) {
  TestBed.configureTestingModule({ providers: [provideRouter([])] });
  const fixture = TestBed.createComponent(InvoiceRailComponent);
  fixture.componentRef.setInput('invoice', invoice);
  fixture.componentRef.setInput('locale', 'fr');
  fixture.detectChanges();
  const el = fixture.nativeElement as HTMLElement;
  const card = (title: string) =>
    [...el.querySelectorAll('section')].find((section) =>
      squash(section.querySelector('h2')?.textContent).startsWith(title),
    ) ?? null;
  const kv = (section: Element | null) =>
    [...(section?.querySelectorAll('dt') ?? [])].map(
      (dt) => `${squash(dt.textContent)} = ${squash(dt.nextElementSibling?.textContent)}`,
    );
  const buttons = (section: Element | null) =>
    [...(section?.querySelectorAll('button[mat-flat-button]') ?? [])].map((b) =>
      squash(b.textContent),
    );
  return { fixture, el, card, kv, buttons };
}

describe('InvoiceRailComponent (fiche 36, rail)', () => {
  it('payée en partie : total, réglé, barre nommée, reste dû de l’API, échéance ; « Enregistrer un paiement »', () => {
    const { card, kv, buttons } = render(partialFixture());
    const settle = card('Règlement');
    expect(kv(settle)).toEqual([
      'Total = 240,00 €',
      'Réglé = 120,00 €',
      'Reste dû = 120,00 €',
      'Échéance = 16/12/2026',
    ]);
    const bar = settle!.querySelector('.progress')!;
    expect(bar.getAttribute('role')).toBe('img');
    expect(squash(bar.getAttribute('aria-label'))).toBe('120,00 € réglés sur 240,00 €');
    expect((bar.querySelector('i') as HTMLElement).style.inlineSize).toBe('50%');
    expect(buttons(settle)).toEqual(['Enregistrer un paiement']);
  });

  it('payée : barre pleine, « Télécharger la facture acquittée »', () => {
    const { card, buttons } = render(paidFixture());
    const settle = card('Règlement');
    expect((settle!.querySelector('.progress i') as HTMLElement).style.inlineSize).toBe('100%');
    expect(buttons(settle)).toEqual(['Télécharger la facture acquittée']);
  });

  it('focusPrimary() met le focus sur l’action pleine de Règlement (après un paiement)', () => {
    const { fixture, card } = render(paidFixture());
    // TestBed attache la racine au document : le bouton peut recevoir le focus.
    expect(fixture.nativeElement.isConnected).toBe(true);
    expect(fixture.componentInstance.focusPrimary()).toBe(true);
    const button = card('Règlement')!.querySelector('button[mat-flat-button]');
    expect(document.activeElement).toBe(button);
    expect(squash(document.activeElement?.textContent)).toBe('Télécharger la facture acquittée');
  });

  it('focusPrimary() sans action pleine (facture annulée) : false', () => {
    const { fixture } = render(voidFixture());
    expect(fixture.componentInstance.focusPrimary()).toBe(false);
  });

  it('annulée : la ligne de l’avoir (lien), pas de bouton', () => {
    const { card, kv, buttons } = render(voidFixture());
    const settle = card('Règlement');
    expect(kv(settle)).toContain('Avoir AV-2026-0003 = − 60,00 €');
    expect(settle!.querySelector('a')?.getAttribute('href')).toBe('/facturation/AV-2026-0003');
    expect(buttons(settle)).toEqual([]);
  });

  it('paiements : mode et référence, date, montant, menu ; un paiement annulé reste, barré, sans menu', () => {
    const invoice = partialFixture({
      payments: [
        paymentFixture(),
        paymentFixture({
          id: 'p2',
          mode: 'cash',
          reference: null,
          cancelledAt: '2026-11-21T08:12:00Z',
        }),
      ],
    });
    const { card } = render(invoice);
    const rows = [...card('Paiements')!.querySelectorAll('li')];
    expect(
      [...rows[0].querySelector('.what')!.children].map((child) => squash(child.textContent)),
    ).toEqual(['Chèque n° 0004512', '16/11/2026']);
    expect(squash(rows[0].querySelector('.amount')?.textContent)).toBe('120,00 €');
    expect(rows[0].querySelector('button')?.getAttribute('aria-label')).toBe(
      'Reçu, annuler le paiement du 16/11/2026',
    );
    expect(rows[1].classList).toContain('cancelled');
    expect(squash(rows[1].textContent)).toContain('Annulé le 21/11/2026');
    expect(rows[1].querySelector('button')).toBeNull();
  });

  it('aucun paiement : « Aucun paiement enregistré »', () => {
    const { card } = render(partialFixture({ payments: [], paid: 0, status: 'due' }));
    expect(squash(card('Paiements')?.querySelector('.empty')?.textContent)).toBe(
      'Aucun paiement enregistré',
    );
  });

  it('séances facturées : date, désignation, « Ouvrir » vers la séance dans le dossier ; absente sans séance', () => {
    const { card } = render(partialFixture());
    const sessions = card('Séances facturées')!;
    const links = [...sessions.querySelectorAll('a')];
    expect(links).toHaveLength(4);
    expect(links[0].getAttribute('href')).toBe(
      '/patients/7c1e0000-0000-4000-8000-000000000002/timeline?focus=e1',
    );
    expect(links[0].getAttribute('aria-label')).toBe(
      'Ouvrir la séance du 05/10/2026 dans le dossier',
    );
    TestBed.resetTestingModule();
    const free = render(
      partialFixture({
        lines: [{ ...partialFixture().lines[0], sessionEntryId: null, serviceId: null }],
      }),
    );
    expect(free.card('Séances facturées')).toBeNull();
  });

  it('historique : liste ordonnée, du plus récent au plus ancien', () => {
    const { card } = render(partialFixture());
    const list = card('Historique')!.querySelector('ol')!;
    const items = [...list.querySelectorAll('li')].map((li) => squash(li.firstChild?.textContent));
    expect(items[0]).toBe('Paiement de 120,00 € par chèque');
    expect(items.at(-1)).toBe('Brouillon créé depuis « À facturer »');
  });

  it('avoir : total négatif, remboursé, à rembourser ; « Enregistrer un remboursement » ; facture annulée ; pas de séances', () => {
    const { card, kv, buttons } = render(creditFixture());
    const settle = card('Règlement');
    expect(kv(settle)).toEqual([
      'Total = − 60,00 €',
      'Remboursé = 0,00 €',
      'À rembourser = 60,00 €',
    ]);
    expect(buttons(settle)).toEqual(['Enregistrer un remboursement']);
    const cancels = card('Facture annulée')!;
    expect(squash(cancels.textContent)).toContain('F-2026-0138');
    expect(cancels.querySelector('a')?.getAttribute('href')).toBe('/facturation/F-2026-0138');
    expect(card('Séances facturées')).toBeNull();
  });

  it('avoir remboursé : « − 60,00 € · remboursement », sans menu ni bouton', () => {
    const { card, buttons } = render(
      creditFixture({
        refundDue: 0,
        paid: 6000,
        payments: [paymentFixture({ id: 'r1', kind: 'refund', mode: 'transfer', amount: 6000 })],
      }),
    );
    expect(buttons(card('Règlement'))).toEqual([]);
    const row = card('Paiements')!.querySelector('li')!;
    expect(squash(row.querySelector('.amount')?.textContent)).toBe('− 60,00 €');
    expect(squash(row.textContent)).toContain('· remboursement');
    expect(row.querySelector('button')).toBeNull();
  });
});
