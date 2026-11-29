import { TestBed } from '@angular/core/testing';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';

import { Invoice } from '../../data/invoice-draft.model';
import { creditFixture, paidFixture, partialFixture } from '../../data/invoice.fixtures';
import { CreditOutcome } from '../../data/invoice.store';
import { CreditNoteDialogComponent, CreditNoteDialogData } from './credit-note-dialog.component';

const squash = (text: string | null | undefined) => (text ?? '').replace(/\s+/g, ' ').trim();

function render(
  issue: CreditNoteDialogData['issue'] = vi.fn(),
  invoice: Invoice = partialFixture(),
) {
  const close = vi.fn();
  TestBed.configureTestingModule({
    providers: [
      {
        provide: MAT_DIALOG_DATA,
        useValue: {
          invoice,
          locale: 'fr',
          number: 'AV-2026-0004',
          issue,
        } satisfies CreditNoteDialogData,
      },
      { provide: MatDialogRef, useValue: { close } },
    ],
  });
  const fixture = TestBed.createComponent(CreditNoteDialogComponent);
  fixture.detectChanges();
  const el = fixture.nativeElement as HTMLElement;
  const button = (text: string) =>
    [...el.querySelectorAll<HTMLButtonElement>('button')].find(
      (b) => squash(b.textContent) === text,
    )!;
  const settle = async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
    fixture.detectChanges();
    await fixture.whenStable();
  };
  const choose = (value: 'full' | 'lines') => {
    el.querySelector<HTMLInputElement>(`input[type="radio"][value="${value}"]`)!.click();
    fixture.detectChanges();
  };
  return { el, close, button, settle, choose, fixture };
}

describe('CreditNoteDialogComponent (« Créer un avoir », fiche 36)', () => {
  it('explication, deux cartes à choix unique, focus initial sur la première, motif ; bouton plein, pas rouge', () => {
    const { el, button } = render();
    expect(squash(el.querySelector('h2')?.textContent)).toBe('Créer un avoir');
    expect(squash(el.querySelector('p.muted')?.textContent)).toBe(
      "Un avoir annule tout ou partie de la facture F-2026-0144. La facture d'origine reste dans vos documents.",
    );
    const group = el.querySelector('[role="radiogroup"]')!;
    expect(group.getAttribute('aria-label')).toBe("Portée de l'avoir");
    const cards = [...group.querySelectorAll('label')].map((label) =>
      [...label.querySelectorAll('b, .d')].map((part) => squash(part.textContent)).join(' | '),
    );
    expect(cards).toEqual([
      'Annuler toute la facture | 4 séances · 240,00 €',
      'Annuler certaines lignes | Cochez les séances facturées à tort.',
    ]);
    expect(group.querySelector('input')?.hasAttribute('cdkFocusInitial')).toBe(true);
    expect(squash(el.querySelector('select')?.selectedOptions[0].textContent)).toBe(
      'Séance annulée, facturée à tort',
    );
    expect(button("Émettre l'avoir").getAttribute('mat-flat-button')).not.toBeNull();
  });

  it('avoir total : encart avec le numéro réservé, le total servi, le reste dû et les séances ; relié au bouton', () => {
    const { el, button } = render();
    const banner = el.querySelector('.banner')!;
    expect(squash(banner.textContent)).toBe(
      "L'avoir AV-2026-0004 de 240,00 € sera émis et la facture sera annulée. Le reste dû passera de 120,00 € à 0,00 €. Les séances du 5 octobre, 12 octobre, 19 octobre et 26 octobre reviendront dans « À facturer ». 120,00 € sont à rembourser.",
    );
    expect(banner.classList).toContain('warn');
    expect(button("Émettre l'avoir").getAttribute('aria-describedby')).toBe(banner.id);
  });

  it('avoir partiel : la liste des lignes à cocher (groupe nommé) ; une ligne sans TVA donne son montant servi', () => {
    const { el, choose, fixture } = render();
    choose('lines');
    const group = el.querySelector('div[role="group"]')!;
    expect(group.getAttribute('aria-label')).toBe('Lignes à annuler');
    expect(el.querySelector('.banner')).toBeNull();
    const boxes = group.querySelectorAll<HTMLInputElement>('input[type="checkbox"]');
    expect(boxes).toHaveLength(4);
    boxes[3].click();
    fixture.detectChanges();
    expect(squash(el.querySelector('.banner')?.textContent)).toBe(
      "L'avoir AV-2026-0004 de 60,00 € sera émis. Le reste dû baissera du montant de l'avoir. La séance du 26 octobre reviendra dans « À facturer ».",
    );
    expect(el.querySelector('.banner.warn')).toBeNull();
    boxes[0].click();
    fixture.detectChanges();
    expect(squash(el.querySelector('.banner')?.textContent)).toContain(
      "L'avoir AV-2026-0004 sera émis pour 2 lignes.",
    );
  });

  it('avoir partiel sans ligne cochée : refusé sur la liste, sans appel', async () => {
    const issue = vi.fn();
    const { el, choose, button, settle } = render(issue);
    choose('lines');
    button("Émettre l'avoir").click();
    await settle();
    expect(issue).not.toHaveBeenCalled();
    expect(squash(el.querySelector('.errmsg')?.textContent)).toBe(
      'Cochez au moins une ligne à annuler.',
    );
  });

  it('motif « Autre » : un texte, obligatoire', async () => {
    const issue = vi.fn();
    const { el, button, settle, fixture } = render(issue);
    const select = el.querySelector('select')!;
    select.value = 'other';
    select.dispatchEvent(new Event('change'));
    fixture.detectChanges();
    expect(el.querySelector('textarea')).not.toBeNull();
    button("Émettre l'avoir").click();
    await settle();
    expect(issue).not.toHaveBeenCalled();
    expect(squash(el.querySelector('.errmsg')?.textContent)).toBe('Précisez le motif.');
  });

  it('facture payée : avoir total « à rembourser » sur fond warning, le reste dû restera de 0,00 €', () => {
    const { el } = render(vi.fn(), paidFixture());
    expect(squash(el.querySelector('.banner.warn')?.textContent)).toBe(
      "L'avoir AV-2026-0004 de 60,00 € sera émis et la facture sera annulée. Le reste dû restera de 0,00 €. La séance du 19 novembre reviendra dans « À facturer ». 60,00 € sont à rembourser.",
    );
  });

  it('émis : le dialogue rend l’avoir', async () => {
    const creditNote = creditFixture({ number: 'AV-2026-0004' });
    const issue = vi.fn().mockResolvedValue({ kind: 'issued', creditNote } satisfies CreditOutcome);
    const { button, settle, close } = render(issue);
    button("Émettre l'avoir").click();
    await settle();
    expect(issue).toHaveBeenCalledWith({
      scope: 'full',
      reasonCode: 'session_cancelled',
      expectedNumber: 'AV-2026-0004',
    });
    expect(close).toHaveBeenCalledWith({ kind: 'issued', creditNote });
  });

  it('409 CREDIT_NOTE_NUMBER_CHANGED : le nouveau numéro, puis l’avoir est demandé avec lui', async () => {
    const issue = vi
      .fn<(input: unknown) => Promise<CreditOutcome>>()
      .mockResolvedValueOnce({ kind: 'number-changed', nextNumber: 'AV-2026-0005' })
      .mockResolvedValueOnce({ kind: 'issued', creditNote: creditFixture() });
    const { el, button, settle, close } = render(issue);
    button("Émettre l'avoir").click();
    await settle();
    expect(close).not.toHaveBeenCalled();
    expect(squash(el.querySelector('.changed')?.textContent)).toBe(
      "Un autre avoir vient d'être émis : celui-ci recevra le numéro suivant.",
    );
    expect(squash(el.querySelector('.banner')?.textContent)).toContain('AV-2026-0005');
    button("Émettre l'avoir").click();
    await settle();
    expect(issue.mock.calls[1][0]).toEqual(
      expect.objectContaining({ expectedNumber: 'AV-2026-0005' }),
    );
  });

  it('422 REASON_TEXT_REQUIRED : sous le motif ; 409 INVOICE_VOID : refus rendu à la page', async () => {
    const issue = vi
      .fn()
      .mockResolvedValueOnce({
        kind: 'refused',
        problem: {
          status: 422,
          code: 'VALIDATION_FAILED',
          errors: [
            {
              field: 'reasonText',
              code: 'REASON_TEXT_REQUIRED',
              message: 'Précisez le motif de l’avoir.',
            },
          ],
        },
      })
      .mockResolvedValueOnce({ kind: 'refused', problem: { status: 409, code: 'INVOICE_VOID' } });
    const { el, button, settle, close, fixture } = render(issue);
    const select = el.querySelector('select')!;
    select.value = 'other';
    select.dispatchEvent(new Event('change'));
    fixture.detectChanges();
    const text = el.querySelector('textarea')!;
    text.value = 'Geste';
    text.dispatchEvent(new Event('input'));
    button("Émettre l'avoir").click();
    await settle();
    expect(squash(el.querySelector('.errmsg')?.textContent)).toBe('Précisez le motif de l’avoir.');
    button("Émettre l'avoir").click();
    await settle();
    expect(close).toHaveBeenCalledWith({
      kind: 'refused',
      problem: { status: 409, code: 'INVOICE_VOID' },
    });
  });
});
