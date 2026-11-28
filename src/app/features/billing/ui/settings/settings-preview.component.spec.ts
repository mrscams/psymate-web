import { TestBed } from '@angular/core/testing';

import { SettingsPreview, SettingsPreviewComponent } from './settings-preview.component';

const base: SettingsPreview = {
  name: 'Claire Moreau',
  title: 'Psychologue clinicienne',
  addressLines: '12 rue des Lilas\n75011 Paris',
  professionalNumber: '759300000',
  siret: '00000000000000',
  email: 'claire.moreau@example.test',
  phone: '01 00 00 00 00',
  regime: 'health_exempt',
  rateBp: null,
  mention: 'TVA non applicable, article 261-4-1° du Code général des impôts',
  footerNote: '',
  invoicePrefix: 'F',
  numberSuffix: '-2026-',
};

function render(preview: SettingsPreview) {
  const fixture = TestBed.createComponent(SettingsPreviewComponent);
  fixture.componentRef.setInput('preview', preview);
  fixture.detectChanges();
  return fixture.nativeElement as HTMLElement;
}

describe('SettingsPreviewComponent (aperçu, fiche 39)', () => {
  it('feuille de la maquette, en français et de gauche à droite (G Q70)', () => {
    const el = render(base);
    const paper = el.querySelector('.paper')!;
    expect(paper.getAttribute('lang')).toBe('fr');
    expect(paper.getAttribute('dir')).toBe('ltr');
    const text = paper.textContent!.replace(/\s+/g, ' ');
    expect(text).toContain('Claire Moreau');
    expect(text).toContain('12 rue des Lilas, 75011 Paris');
    expect(text).toContain('N° professionnel 759300000');
    expect(text).toContain('SIRET 000 000 000 00000');
    expect(text).toContain('Facture acquittée');
    expect(text).toContain('N° F-2026-0146');
    expect(text).toContain('60,00');
    expect(el.querySelector('[data-testid="preview-mention"]')?.textContent).toBe(
      'TVA non applicable, article 261-4-1° du Code général des impôts.',
    );
    expect(el.querySelector('.p-foot')?.textContent).toBe(
      'Claire Moreau · Psychologue clinicienne · claire.moreau@example.test · 01 00 00 00 00',
    );
    expect(el.querySelector('figcaption')?.textContent?.trim()).toBe(
      "Aperçu sur une facture d'exemple",
    );
  });

  it('mention de bas de page saisie reprise ; régime assujetti : HT, TVA, TTC, sans mention ni montant calculé', () => {
    const el = render({
      ...base,
      regime: 'liable',
      rateBp: 2000,
      mention: null,
      footerNote: 'Membre d’une AGA.',
    });
    const text = el.querySelector('.p-tot')!.textContent!.replace(/\s+/g, ' ');
    expect(text).toContain('Total HT');
    expect(text).toContain('TVA 20 %');
    expect(text).toContain('Total TTC');
    // TVA et TTC viennent de l'API à l'émission (G Q69) : rien n'est calculé ici.
    expect(text).not.toContain('72,00');
    expect(el.querySelector('[data-testid="preview-mention"]')).toBeNull();
    expect(el.querySelector('.p-legal')?.textContent).toContain('Membre d’une AGA.');
  });

  it('la feuille reste en clair dans les trois thèmes : elle n’emploie que les tokens --paper-*', () => {
    render(base);
    // Styles du composant, injectés par Angular dans le document (encapsulation émulée).
    const css = [...document.querySelectorAll('style')]
      .map((style) => style.textContent ?? '')
      .find((text) => text.includes('.paper[') && text.includes('.stamp['))!;
    expect(css).toBeDefined();
    const rules = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map(([, selector, body]) => ({
      selector: selector.trim(),
      tokens: [...body.matchAll(/var\((--[\w-]+)\)/g)].map(([, token]) => token),
    }));
    const colors = (rule: { tokens: string[] }) =>
      rule.tokens.filter((token) => !token.startsWith('--font'));
    for (const rule of rules) {
      if (rule.selector.startsWith('figcaption')) continue; // légende, hors de la feuille
      for (const token of colors(rule)) {
        // Seule l'ombre portée, dessinée hors de la feuille, suit le voile du thème.
        if (token === '--scrim') continue;
        expect(token, rule.selector).toMatch(/^--paper-/);
      }
    }
    const paper = rules.find((rule) => /^\.paper\[/.test(rule.selector))!;
    expect(paper.tokens).toEqual(
      expect.arrayContaining(['--paper-surface', '--paper-text', '--paper-border']),
    );
    expect(css).toMatch(/\.paper\[[^{]*\{[^}]*color-scheme:\s*light/);
  });
});
