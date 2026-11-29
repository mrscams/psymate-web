import { ComponentFixture, TestBed } from '@angular/core/testing';

import { PasswordRulesComponent } from './password-rules.component';

function states(fixture: ComponentFixture<PasswordRulesComponent>): string[] {
  return [...(fixture.nativeElement as HTMLElement).querySelectorAll('li')].map(
    (li) => li.getAttribute('data-state') ?? '',
  );
}

function render(password: string, personal: readonly string[] = []) {
  const fixture = TestBed.createComponent(PasswordRulesComponent);
  fixture.componentRef.setInput('id', 'rules');
  fixture.componentRef.setInput('password', password);
  fixture.componentRef.setInput('personal', personal);
  fixture.detectChanges();
  return fixture;
}

describe('PasswordRulesComponent', () => {
  it('vide : trois règles en attente', () => {
    const fixture = render('');
    expect(states(fixture)).toEqual(['pending', 'pending', 'pending']);
    expect((fixture.nativeElement as HTMLElement).textContent).toContain(
      'Pas un mot de passe courant, ni votre nom ni votre e-mail',
    );
  });

  it('au fil de la saisie : les trois règles se cochent, texte lu par le lecteur d’écran', () => {
    const fixture = render('Court-1');
    expect(states(fixture)).toEqual(['pending', 'ok', 'pending']);
    fixture.componentRef.setInput('password', 'toutenminuscules');
    fixture.detectChanges();
    expect(states(fixture)).toEqual(['ok', 'pending', 'ok']);
    fixture.componentRef.setInput('password', 'Avec-Majuscule-2026');
    fixture.detectChanges();
    expect(states(fixture)).toEqual(['ok', 'ok', 'ok']);
    expect((fixture.nativeElement as HTMLElement).querySelector('.sr-only')?.textContent).toBe(
      'règle respectée',
    );
  });

  it('mot de passe courant : la troisième règle reste en attente, sans tenir compte de la casse', () => {
    const fixture = render('MotDePasse1234');
    expect(states(fixture)).toEqual(['ok', 'ok', 'pending']);
  });

  it('e-mail du compte dans le mot de passe : la troisième règle reste en attente', () => {
    const personal = ['camille.martin@example.test'];
    const fixture = render('Camille.Martin-2026', personal);
    expect(states(fixture)).toEqual(['ok', 'ok', 'pending']);
    fixture.componentRef.setInput('password', 'Fil-Rouge-Calme-2026');
    fixture.detectChanges();
    expect(states(fixture)).toEqual(['ok', 'ok', 'ok']);
  });

  it('422 PASSWORD_POLICY : la règle fautive passe en erreur avec le message du serveur, jusqu’à la prochaine saisie', () => {
    // Coché ici, refusé par le serveur : le serveur reste juge.
    const fixture = render('Mot-De-Passe-Compromis-1');
    expect(states(fixture)).toEqual(['ok', 'ok', 'ok']);
    fixture.componentRef.setInput('problems', [
      { field: 'password', code: 'PASSWORD_COMPROMISED', message: 'Mot de passe trop courant.' },
      { field: 'password', code: 'PASSWORD_CASE', message: 'Casse insuffisante.' },
    ]);
    fixture.detectChanges();
    expect(states(fixture)).toEqual(['ok', 'ko', 'ko']);
    expect((fixture.nativeElement as HTMLElement).textContent).toContain(
      'Mot de passe trop courant.',
    );
    fixture.componentRef.setInput('password', 'Mot-De-Passe-Compromis-12');
    fixture.detectChanges();
    expect(states(fixture)).toEqual(['ok', 'ok', 'ok']);
  });
});
