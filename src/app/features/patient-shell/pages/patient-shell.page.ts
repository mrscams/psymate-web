import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  ElementRef,
  inject,
  Injector,
  input,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, NavigationEnd, Router, RouterLink, RouterOutlet } from '@angular/router';
import { filter, map } from 'rxjs';

import { ShortcutService } from '../../../core/shortcuts';
import {
  PatientHeaderComponent,
  PatientSessionInfo,
  SessionBarComponent,
  SidePanelService,
  StateComponent,
  ToastService,
  UNCLOSED_SESSION_AFTER_MIN,
} from '../../../shared/ui';
import { StateKind, stateKind } from '../../../shared/util';
import { CaptureBlockComponent, CapturedEntry } from '../../capture';
import { ENTRY_QUERY_PARAM, EntryPrefill, openEntryEditor } from '../../entries';
import { connectLinkEditor, LINK_QUERY_PARAM } from '../../graph';
import { OverviewWindowComponent } from '../../overview';
import { ProfileAddComponent } from '../../profile360';
import { ShellTab } from '../data/patient-shell.model';
import { PatientShellStore } from '../data/patient-shell.store';
import {
  CloseSessionPanel,
  CloseSessionPanelData,
  CloseSessionResult,
} from '../panels/close-session.panel';
import { CAPTURE_FOCUS_STATE } from '../patient-shell.params';
import { SessionContextComponent } from '../ui/session-context.component';
import {
  closedToastText,
  finalLoadError,
  sessionProblemText,
  toHeaderInfo,
} from '../ui/shell-labels';

/**
 * Page patient /patients/:id (B2, fiche 00 §2 ; UX-S2 et UX-S3, propositions 04 et 04b) : la barre
 * de séance (pm-session-bar : chronomètre, durée prévue, dépassement, Clôturer, Reprendre) tant
 * qu'une séance est ouverte, l'en-tête compact (pm-patient-header, nourri par le PatientShellStore ;
 * son onglet 1 devient « Séance » et mène à /patients/:id/session), la colonne de contenu
 * (.pad-layout : en séance, le bloc de saisie au-dessus de l'onglet courant et la colonne latérale
 * de contexte de 340 px ; aucune saisie sans séance, UX-S1), et l'onglet courant dans le
 * router-outlet (overview, session, timeline, graph, search). Le store est fourni ici : les onglets
 * l'injectent et y rangent leur état, qui survit aux changements d'onglet tant que le dossier reste
 * ouvert. 403 PATIENT_FORBIDDEN et 404 : état erreur du shell, sans redirection.
 * UX-S3 : une séance démarrée ouvre l'onglet Séance ; un dossier ouvert sur l'onglet 1 avec une
 * séance en cours y va une fois ; la clôture passe par le panneau latéral de 520 px.
 */
@Component({
  selector: 'pm-patient-shell-page',
  imports: [
    CaptureBlockComponent,
    OverviewWindowComponent,
    PatientHeaderComponent,
    ProfileAddComponent,
    RouterLink,
    RouterOutlet,
    SessionBarComponent,
    SessionContextComponent,
    StateComponent,
  ],
  providers: [PatientShellStore],
  templateUrl: './patient-shell.page.html',
  styleUrl: './patient-shell.page.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  // UX-S5, UX-S6, UX-S9, M13-05 : sur les onglets Séance, Vue d'ensemble, Timeline, Graphe et Profil 360 le
  // <main> n'a ni borne ni marge (data.contentWidth full) ; la page pose alors ses marges
  // intérieures et la barre de séance perd ses marges négatives.
  host: {
    '[class.full-bleed]':
      "activeTab() === 'session' || activeTab() === 'overview' || activeTab() === 'timeline' || activeTab() === 'graph' || activeTab() === 'profile'",
  },
})
export class PatientShellPage {
  /** :id de la route (withComponentInputBinding). */
  readonly id = input.required<string>();

  protected readonly store = inject(PatientShellStore);
  /** Au-delà de 3 h : barre grise « non clôturée » (UX-A8), durée proposée = durée prévue. */
  protected readonly unclosedAfterMin = UNCLOSED_SESSION_AFTER_MIN;
  private readonly router = inject(Router);
  private readonly toast = inject(ToastService);
  private readonly shortcuts = inject(ShortcutService);
  private readonly injector = inject(Injector);
  private readonly route = inject(ActivatedRoute);
  /** Le bloc de saisie, présent seulement pendant une séance ouverte. */
  private readonly captureBar = viewChild(CaptureBlockComponent);
  /** Demande de focus en attente : servie dès que le bloc existe (onglet Séance) ou qu'il n'y a pas de séance. */
  private readonly focusRequest = signal<{ quiet?: boolean } | null>(null);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly panels = inject(SidePanelService);

  /** `?entry=<id>` : correction d'une entrée, le panneau se rouvre au rechargement (fiche 05). */
  private readonly entryParam = toSignal(
    this.route.queryParamMap.pipe(map((params) => params.get(ENTRY_QUERY_PARAM))),
  );

  /** `?link=<entryId>` : l'éditeur de lien est ouvert (features/graph le pose et le retire). */
  private readonly linkParam = toSignal(
    this.route.queryParamMap.pipe(map((params) => params.get(LINK_QUERY_PARAM))),
  );

  private readonly navigated = toSignal(
    this.router.events.pipe(filter((event) => event instanceof NavigationEnd)),
  );

  /** Onglet affiché (data.tab de la route enfant) : la bascule Vue n'existe que sur l'onglet 1. */
  protected readonly activeTab = computed<ShellTab | null>(() => {
    this.navigated();
    return (this.route.firstChild?.snapshot.data['tab'] as ShellTab | undefined) ?? null;
  });

  /**
   * « Ajouter au profil » au bout de la ligne des onglets (fiche 30, G Q54) : onglet Profil 360
   * seulement, dossier lu, jamais pour un patient archivé.
   */
  protected readonly showProfileAdd = computed(
    () => this.activeTab() === 'profile' && !!this.store.patient() && !this.store.archived(),
  );

  protected readonly headerPatient = computed(() => {
    const patient = this.store.patient();
    return patient ? toHeaderInfo(patient, this.store.followedSince()) : null;
  });

  protected readonly headerSession = computed<PatientSessionInfo>(() => {
    const current = this.store.currentSession();
    if (current) {
      return { kind: 'current', startedAt: current.startedAt, modality: current.modality };
    }
    const last = this.store.lastSession();
    if (last) {
      return {
        kind: 'last',
        date: last.startedAt,
        modality: last.modality,
        durationMin: last.durationMin,
      };
    }
    return { kind: 'none' };
  });

  /** Mode séance : barre de séance, onglet « Séance », bloc déplié, colonne latérale. */
  protected readonly inSession = computed(() => this.store.currentSession() !== null);
  /**
   * Bloc de saisie et colonne de contexte : sur l'onglet Séance seulement (14 novembre 2026). Les
   * autres onglets gardent leur page entière pendant une séance, coiffée de la barre de séance.
   */
  protected readonly onSessionTab = computed(
    () => this.inSession() && this.activeTab() === 'session',
  );

  /**
   * L'onglet Séance montre le carnet vide (rien de noté) : la colonne latérale donne alors la séance
   * précédente plutôt que de répéter « Prévu la dernière fois » (04b, état 2).
   */
  protected readonly padEmpty = computed(
    () => this.activeTab() === 'session' && stateKind(this.store.noted()) === 'empty',
  );

  /** L'en-tête montre le chargement et l'erreur qu'un nouvel essai peut lever (5xx, réseau). */
  protected readonly headerState = computed<StateKind | null>(() => {
    if (this.store.patient()) return null;
    return this.store.status() === 'error' ? 'error' : 'loading';
  });

  /** 403 PATIENT_FORBIDDEN, 404 : état erreur du shell, sans « Réessayer » ni redirection. */
  protected readonly finalError = computed(() =>
    this.store.status() === 'error' ? finalLoadError(this.store.problem()) : null,
  );

  constructor() {
    // Un autre :id (lien, historique) recharge le dossier ; le même :id ne refait rien.
    effect(() => {
      const id = this.id();
      untracked(() => {
        if (this.store.patientId() !== id) void this.store.load(id);
      });
    });

    // Dossier ouvert sur l'onglet 1 avec une séance en cours (rechargement, lien) : l'onglet
    // Séance, une fois par dossier lu, requête gardée ; « Vue d'ensemble » reste à un clic.
    let routedFor: string | null = null;
    effect(() => {
      const patient = this.store.patient();
      const session = this.store.currentSession();
      if (!patient || patient.id === routedFor) return;
      routedFor = patient.id;
      if (session && untracked(this.activeTab) === 'overview') {
        untracked(() => void this.goToSession(patient.id, true));
      }
    });

    // Focus demandé (Démarrer, clôture, arrivée depuis la création) : le bloc de saisie n'existe que
    // sur l'onglet Séance, atteint après une navigation ; on attend donc qu'il soit rendu. Sans
    // séance ouverte, le bouton « Démarrer la séance » de l'en-tête, seul point de départ d'une saisie.
    effect(() => {
      const request = this.focusRequest();
      if (!request) return;
      const bar = this.captureBar();
      const inSession = this.inSession();
      // Le bloc encore présent juste après une clôture n'est pas une cible : il disparaît au rendu.
      if (bar && inSession) {
        untracked(() => {
          this.focusRequest.set(null);
          bar.focus(request);
        });
        return;
      }
      if (!inSession && this.store.patient()) {
        untracked(() => {
          this.focusRequest.set(null);
          afterNextRender(
            () =>
              this.host.nativeElement.querySelector<HTMLElement>('button.start-session')?.focus(),
            { injector: this.injector },
          );
        });
      }
    });

    // « Noter » de la colonne latérale (04b, état 2) : le bloc reçoit « <point> : », caret à la fin ;
    // la demande est consommée.
    effect(() => {
      const request = this.store.prefillRequest();
      const bar = this.captureBar();
      if (!request || !bar) return;
      untracked(() => {
        bar.prefill(request.text);
        this.store.clearPrefill();
      });
    });

    // Arrivée depuis la création du patient (B3 flux 2, étape 3) : une fois le dossier lu, le bloc
    // de saisie prend le focus s'il y a une séance ouverte, champs repliés (ils recouvriraient
    // l'indice de première entrée ; la première frappe les ouvre) ; sinon le bouton « Démarrer la
    // séance », puisqu'aucune saisie n'est possible sans séance.
    const state = this.router.currentNavigation()?.extras.state;
    if (state?.[CAPTURE_FOCUS_STATE] === true) {
      const arrival = effect(() => {
        if (!this.store.patient()) return;
        arrival.destroy();
        untracked(() => this.focusCapture({ quiet: true }));
      });
    }

    // Éditeur d'entrée (M1-08) : N ouvre une nouvelle entrée ; ?entry=<id> ouvre sa correction.
    inject(DestroyRef).onDestroy(
      this.shortcuts.register(
        'n',
        () => this.newEntry(),
        $localize`:Aide des raccourcis@@shortcuts.n:Nouvelle entrée`,
      ),
    );
    effect(() => {
      const entryId = this.entryParam();
      const patient = this.store.patient();
      if (!entryId || !patient) return;
      untracked(() => {
        const ref = openEntryEditor(patient.id, { entryId, injector: this.injector });
        void ref?.closed.then((saved) => {
          if (saved) this.store.noteWrite();
        });
      });
    });
    // Éditeur de lien (M2-04) : L lie l'entrée ouverte ; ?link=<id> s'ouvre après ?entry=.
    connectLinkEditor(() => this.store.patient());
    // Sa fermeture (?link= retiré de l'URL) : un lien a pu être posé, les projections se relisent.
    let link = untracked(() => this.linkParam() ?? null);
    effect(() => {
      const current = this.linkParam() ?? null;
      if (current === link) return;
      const closed = link !== null && current === null;
      link = current;
      if (closed) untracked(() => this.store.noteWrite());
    });
  }

  /** L'indice de première entrée attend la séance d'accueil avant d'ouvrir l'éditeur. */
  protected readonly preparingFirstEntry = signal(false);

  /**
   * « Nouvelle entrée » de l'indice de première entrée (M7-03) : la séance d'accueil arrive en
   * différé après la création du patient ; on s'assure qu'une séance existe (relecture de la séance
   * courante) avant d'ouvrir l'éditeur, qui la présélectionne. Sans séance au bout de l'attente,
   * l'éditeur s'ouvre quand même et affiche le refus de l'API sous le champ Séance.
   */
  protected async firstEntry(): Promise<void> {
    if (this.preparingFirstEntry()) return;
    this.preparingFirstEntry.set(true);
    try {
      await this.store.waitForSession();
    } finally {
      this.preparingFirstEntry.set(false);
    }
    this.newEntry();
  }

  /**
   * N, ou le bloc de saisie (Ctrl+Entrée et « Détailler » : saisie interprétée ; Entrée sur un champ
   * vide) : nouvelle entrée dans l'éditeur. Le bouton « + » de l'en-tête a disparu avec UX-S2 (04b).
   */
  protected newEntry(prefill: EntryPrefill | null = null): void {
    if (this.panels.isOpen() || !this.store.patient()) return;
    const ref = openEntryEditor(this.id(), {
      prefill: prefill ?? undefined,
      injector: this.injector,
    });
    // La saisie est dans le brouillon de l'éditeur : le bloc se vide (pas de doublon à la 2e Entrée).
    if (ref && prefill) this.captureBar()?.clear();
    // Toute entrée enregistrée est une écriture : les projections (vue d'ensemble, onglet Séance,
    // timeline, graphe, recherche) se relisent, et l'en-tête relit la séance courante (une séance
    // créée depuis l'éditeur s'ouvre).
    void ref?.closed.then((saved) => {
      if (saved) this.store.noteWrite();
    });
  }

  /** Entrée créée par le bloc de saisie (Entrée, Ctrl+S) : les projections se relisent, la ligne est surlignée. */
  protected captured(entry: CapturedEntry): void {
    if (entry.id) this.store.noteWrite(entry.id);
  }

  protected reload(): void {
    void this.store.load(this.id());
  }

  /**
   * Démarrer : la barre de séance apparaît, l'onglet Séance s'ouvre (proposition 04b, état 2 : pas
   * de toast, la couleur et le chronomètre le disent ; une annonce polie pour les lecteurs d'écran),
   * le bloc de saisie prend le focus.
   */
  protected async start(): Promise<void> {
    if (await this.store.startSession()) {
      await this.goToSession(this.id(), false);
      this.announce(
        $localize`:Annonce après le démarrage d'une séance@@patientShell.session.started:Séance démarrée.`,
      );
      this.focusCapture();
    } else if (this.store.actionProblem()) {
      this.toast.warning(sessionProblemText(this.store.actionProblem()));
    }
  }

  /**
   * Panneau de clôture (520 px) ; les touches globales sont suspendues tant qu'il est ouvert.
   * Clôturée : toast de 6 s avec « Modifier » (l'éditeur sur la séance, dans la grâce), retour
   * de l'onglet Séance à la vue d'ensemble, ou à la liste ; 409 : avis, l'en-tête a été relu.
   * Seule navigation après la clôture : l'onglet Séance ne redirige qu'à l'arrivée.
   */
  protected async openClose(): Promise<void> {
    const ref = this.panels.open<CloseSessionPanel, CloseSessionPanelData, CloseSessionResult>(
      CloseSessionPanel,
      { data: { store: this.store, unclosedAfterMin: this.unclosedAfterMin }, width: 520 },
    );
    if (!ref) return;
    this.shortcuts.enabled.set(false);
    const result = await ref.closed;
    this.shortcuts.enabled.set(true);
    if (result === 'closed' || result === 'closed-list') {
      const closed = this.store.lastClosed();
      if (closed) {
        this.toast.success(closedToastText(closed.session.durationMin, closed.withSummary), {
          label: $localize`:Action du toast de clôture@@patientShell.session.closedEdit:Modifier`,
          handler: () => this.editClosed(closed.session.id),
        });
        // M15-22 : la facturation demandée a échoué, la clôture reste faite. La séance est dans
        // « À facturer » (lien vers l'onglet), ou restée dans un brouillon (lien vers les brouillons).
        if (closed.billingFailed === 'billable') {
          this.toast.warning(
            $localize`:Toast, facturation échouée après la clôture@@patientShell.session.billingFailed:Séance clôturée, mais la facturation n'a pas abouti.`,
            {
              label: $localize`:Action du toast, facturation échouée@@patientShell.session.billingFailedLink:Voir « À facturer »`,
              handler: () => void this.router.navigate(['/facturation', 'a-facturer']),
            },
          );
        } else if (closed.billingFailed === 'draft') {
          this.toast.warning(
            $localize`:Toast, facture restée en brouillon après la clôture@@patientShell.session.billingDraft:Séance clôturée, mais sa facture est restée en brouillon.`,
            {
              label: $localize`:Action du toast, facture restée en brouillon@@patientShell.session.billingDraftLink:Voir les brouillons`,
              handler: () =>
                void this.router.navigate(['/facturation'], { queryParams: { statut: 'draft' } }),
            },
          );
        }
      }
      if (result === 'closed-list') {
        await this.router.navigate(['/patients']);
      } else {
        if (this.activeTab() === 'session') await this.router.navigate(['/patients', this.id()]);
        this.focusCapture();
      }
    } else if (result === 'conflict') {
      this.toast.warning(sessionProblemText(this.store.actionProblem()));
      if (this.activeTab() === 'session') await this.router.navigate(['/patients', this.id()]);
    }
    this.store.clearActionProblem();
  }

  /** « Modifier » du toast : l'éditeur d'entrée sur la séance clôturée (modalité, durée). */
  private editClosed(sessionId: string): void {
    const ref = openEntryEditor(this.id(), { entryId: sessionId, injector: this.injector });
    void ref?.closed.then((saved) => {
      if (saved) this.store.noteWrite();
    });
  }

  /** « Reprendre » de la barre grise : l'onglet Séance. */
  protected resume(): void {
    void this.goToSession(this.id(), false);
  }

  /** L'onglet Séance ; la requête (?entry=, ?link= : éditeurs ouverts par un lien) est gardée. */
  private goToSession(patientId: string, replaceUrl: boolean): Promise<boolean> {
    return this.router.navigate(['/patients', patientId, 'session'], {
      replaceUrl,
      queryParamsHandling: 'preserve',
    });
  }

  /** Une annonce polie, sans toast (region aria-live de la page). */
  protected readonly announcement = signal('');

  private announce(text: string): void {
    this.announcement.set('');
    setTimeout(() => this.announcement.set(text), 50);
  }

  /**
   * Après Démarrer ou Clôturer, le bouton utilisé disparaît (de l'en-tête, de la barre de séance) :
   * le bloc de saisie prend le focus (B3 flux 3 et 6 : on démarre la séance puis on note au clavier) ;
   * sans séance ouverte (après Clôturer), le bouton « Démarrer la séance », seul point de départ
   * d'une saisie. Après le prochain rendu : le bloc n'apparaît qu'avec la séance.
   */
  private focusCapture(options: { quiet?: boolean } = {}): void {
    this.focusRequest.set({ ...options });
  }
}
