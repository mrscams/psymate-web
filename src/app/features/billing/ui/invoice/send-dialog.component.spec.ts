import { TestBed } from '@angular/core/testing';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';

import { settingsFixture } from '../../data/billing-settings.fixtures';
import { Invoice } from '../../data/invoice-draft.model';
import { partialFixture } from '../../data/invoice.fixtures';
import { proposedTemplate } from '../../data/invoice.model';
import { SendDialogComponent, SendDialogData } from './send-dialog.component';

const squash = (text: string | null | undefined) => (text ?? '').replace(/\s+/g, ' ').trim();

function render(
  send: SendDialogData['send'] = vi.fn().mockResolvedValue({ ok: true }),
  email: string | null = 'lea.m@example.test',
  invoice: Invoice = partialFixture(),
) {
  const close = vi.fn();
  const templates = settingsFixture().emailTemplates;
  TestBed.configureTestingModule({
    providers: [
      {
        provide: MAT_DIALOG_DATA,
        useValue: {
          invoice,
          email,
          templates,
          template: proposedTemplate(invoice),
          send,
        } satisfies SendDialogData,
      },
      { provide: MatDialogRef, useValue: { close } },
    ],
  });
  const fixture = TestBed.createComponent(SendDialogComponent);
  fixture.detectChanges();
  const el = fixture.nativeElement as HTMLElement;
  const field = (id: string) => el.querySelector<HTMLInputElement>(`#field-send-${id}`)!;
  const button = (text: string) =>
    [...el.querySelectorAll<HTMLButtonElement>('button')].find(
      (b) => squash(b.textContent) === text,
    )!;
  const settle = async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
    fixture.detectChanges();
    await fixture.whenStable();
  };
  return { el, close, field, button, settle, fixture, templates };
}

describe('SendDialogComponent (« Envoyer la facture », fiche 36)', () => {
  it('À (adresse de la fiche, focus initial), objet et message du modèle, pièce jointe, mention', () => {
    const { el, field, templates } = render();
    expect(squash(el.querySelector('h2')?.textContent)).toBe('Envoyer la facture');
    expect(field('to').value).toBe('lea.m@example.test');
    expect(field('to').hasAttribute('cdkFocusInitial')).toBe(true);
    expect(field('to').getAttribute('dir')).toBe('auto');
    expect(field('subject').value).toBe(templates.invoice.subject);
    expect((el.querySelector('#field-send-body') as HTMLTextAreaElement).value).toBe(
      templates.invoice.body,
    );
    expect(squash(el.querySelector('.attachment')?.textContent)).toBe('F-2026-0144.pdf');
    expect(squash(el.querySelector('.hint')?.textContent)).toBe(
      'Le message part de PsyMate à votre nom ; les réponses arrivent sur votre adresse. Il ne contient aucune information de suivi.',
    );
    // Pas de choix de modèle hors retard.
    expect(el.querySelector('.seg')).toBeNull();
  });

  it('sans adresse dans la fiche : « À » est vide et bloque l’envoi', async () => {
    const send = vi.fn();
    const { el, field, button, settle } = render(send, null);
    expect(field('to').value).toBe('');
    button('Envoyer').click();
    await settle();
    expect(send).not.toHaveBeenCalled();
    expect(squash(el.querySelector('#field-send-to-error')?.textContent)).toBe(
      "Indiquez l'adresse e-mail du destinataire.",
    );
  });

  it('envoi : à, objet, message et modèle ; le dialogue rend l’adresse', async () => {
    const send = vi.fn().mockResolvedValue({ ok: true });
    const { button, settle, close, templates } = render(send);
    button('Envoyer').click();
    await settle();
    expect(send).toHaveBeenCalledWith({
      to: 'lea.m@example.test',
      subject: templates.invoice.subject,
      body: templates.invoice.body,
      template: 'invoice',
    });
    expect(close).toHaveBeenCalledWith({ to: 'lea.m@example.test' });
  });

  it('facture en retard : le modèle de relance est proposé, l’autre reste au choix', async () => {
    const send = vi.fn().mockResolvedValue({ ok: true });
    const { el, field, button, settle, templates, fixture } = render(
      send,
      'lea.m@example.test',
      partialFixture({ overdue: true }),
    );
    const seg = el.querySelector('.seg')!;
    const choices = [...seg.querySelectorAll('button')];
    expect(choices.map((b) => [squash(b.textContent), b.getAttribute('aria-pressed')])).toEqual([
      ["Envoi d'une facture", 'false'],
      ["Relance d'une facture en retard", 'true'],
    ]);
    expect(field('subject').value).toBe(templates.reminder.subject);
    choices[0].click();
    fixture.detectChanges();
    expect(field('subject').value).toBe(templates.invoice.subject);
    choices[1].click();
    fixture.detectChanges();
    button('Envoyer').click();
    await settle();
    expect(send).toHaveBeenCalledWith(expect.objectContaining({ template: 'reminder' }));
  });

  it('422 EMAIL_INVALID : sous « À » ; 429 TOO_MANY_EMAILS : message dans le dialogue', async () => {
    const send = vi
      .fn()
      .mockResolvedValueOnce({
        ok: false,
        problem: {
          status: 422,
          code: 'VALIDATION_FAILED',
          errors: [{ field: 'to', code: 'EMAIL_INVALID', message: 'Adresse e-mail invalide.' }],
        },
      })
      .mockResolvedValueOnce({ ok: false, problem: { status: 429, code: 'TOO_MANY_EMAILS' } });
    const { el, field, button, settle, close, fixture } = render(send);
    button('Envoyer').click();
    await settle();
    expect(squash(el.querySelector('#field-send-to-error')?.textContent)).toBe(
      'Adresse e-mail invalide.',
    );
    field('to').value = 'lea.martin@example.test';
    field('to').dispatchEvent(new Event('input'));
    fixture.detectChanges();
    button('Envoyer').click();
    await settle();
    expect(squash(el.querySelector('[role="alert"]')?.textContent)).toBe(
      "Trop d'envois en une heure : réessayez plus tard. Rien n'a été envoyé.",
    );
    expect(close).not.toHaveBeenCalled();
  });

  it('403 ACCOUNT_NOT_APPROVED : le dialogue dit que l’envoi attend la validation du dossier, et reste ouvert', async () => {
    const send = vi
      .fn()
      .mockResolvedValue({ ok: false, problem: { status: 403, code: 'ACCOUNT_NOT_APPROVED' } });
    const { el, button, settle, close } = render(send);
    button('Envoyer').click();
    await settle();
    expect(squash(el.querySelector('[role="alert"]')?.textContent)).toBe(
      "L'envoi par e-mail est ouvert une fois votre dossier professionnel validé. D'ici là, téléchargez le PDF. Rien n'a été envoyé.",
    );
    expect(close).not.toHaveBeenCalled();
  });
});
