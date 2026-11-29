import { computed, inject } from '@angular/core';
import { patchState, signalStore, withComputed, withMethods, withState } from '@ngrx/signals';

import { ApiProblem, asProblem } from '../../../core/http';
import { PreferencesStore } from '../../../core/preferences';
import { failed, idle, Loadable, loaded, loading } from '../../../shared/util';
import { PatientShellApi } from './patient-shell.api';
import {
  CloseBilling,
  CloseBillingContext,
  CloseDraft,
  CloseSessionInput,
  ContactInput,
  isBillableSession,
  isClosed,
  isOpen,
  NotedEntry,
  parisToday,
  SessionContext,
  SessionModality,
  ShellPatient,
  ShellSession,
  ShellTab,
} from './patient-shell.model';

/** idle | loading (lecture du dossier) | saving (action de séance) | error (lecture échouée). */
export type ShellStatus = 'idle' | 'loading' | 'saving' | 'error';

/**
 * Première entrée du dossier (M7-03) : unknown tant que rien n'est lu (ou dossier déjà suivi :
 * pas de lecture), pending si le dossier n'a encore aucune entrée saisie, done sinon.
 */
export type FirstEntryState = 'unknown' | 'pending' | 'done';

/** Phrase de lien d'une entrée notée (GET /api/entries/{id}/links) : lue, absente, ou en échec. */
export interface LinkSentenceState {
  status: 'loading' | 'loaded' | 'error';
  sentence: string | null;
  count: number;
}

/** La dernière séance clôturée depuis ce dossier, pour le toast « Modifier » (UX-S3). */
export interface ClosedSessionNotice {
  session: ShellSession;
  withSummary: boolean;
  /**
   * La facturation demandée au panneau (dismiss, ou facture acquittée) a échoué après la clôture
   * réussie (M15-22) : la clôture reste faite, la page ajoute un toast d'avertissement.
   */
  billingFailed: BillingFailure | null;
}

/**
 * Échec de la facturation demandée à la clôture : `billable`, la séance est (ou est revenue) dans
 * « À facturer » ; `draft`, elle est restée dans un brouillon (émission refusée et brouillon non
 * supprimé) : le toast mène alors aux brouillons.
 */
export type BillingFailure = 'billable' | 'draft';

interface PatientShellState {
  patientId: string | null;
  patient: ShellPatient | null;
  /** Séance ouverte (« en cours depuis… »), null sinon. */
  currentSession: ShellSession | null;
  /** Dernière séance ou dernier contact clôturé (« Dernière séance : … »), null sinon. */
  lastSession: ShellSession | null;
  /** État mémorisé de chaque onglet (filtres, zoom, position), tant que le dossier reste ouvert. */
  tabs: Partial<Record<ShellTab, unknown>>;
  status: ShellStatus;
  /** Problème de la lecture du dossier (403 PATIENT_FORBIDDEN, 404, 5xx) : état erreur du shell. */
  problem: ApiProblem | null;
  /** Problème de la dernière action de séance (409, 422) : le dossier reste affiché. */
  actionProblem: ApiProblem | null;
  /**
   * Compteur des écritures faites depuis le dossier (entrée enregistrée ou corrigée, lien, séance
   * démarrée, clôturée, contact) : les onglets qui lisent une projection (vue d'ensemble, timeline,
   * graphe, recherche) le suivent pour la relire (handbook §6.5, règle 11 : on relit, on ne
   * recalcule pas). Croissant, jamais remis à zéro.
   */
  revision: number;
  /** Indice « notez la première entrée » : lu sur le résumé de la chronologie, jamais déduit localement. */
  firstEntry: FirstEntryState;
  /**
   * Mois (AAAA-MM) de la plus ancienne séance du dossier, null s'il n'y en a aucune, undefined tant
   * qu'il n'est pas lu (ou si la lecture a échoué) : borne le « suivi·e depuis » de l'en-tête.
   */
  firstSessionMonth: string | null | undefined;
  // ---- onglet Séance (UX-S3)
  /** Séance dont `noted`, `links` et `context` parlent ; null hors séance. */
  notedSessionId: string | null;
  /** « Noté pendant cette séance » : la chronologie filtrée sur la séance ouverte. */
  noted: Loadable<NotedEntry[]>;
  /** Phrase de lien par entrée notée (seules celles qui ont un lien sont lues). */
  links: Record<string, LinkSentenceState>;
  /** Séance précédente, rappels et vocabulaire, lus une fois par séance ouverte. */
  context: Loadable<SessionContext>;
  /** Dernière entrée créée depuis le dossier (bloc de saisie) : sa ligne est surlignée 2 s. */
  lastWrittenId: string | null;
  /** Brouillon du panneau de clôture (Échap, voile) ; effacé à la clôture. */
  closeDraft: CloseDraft | null;
  /** Dernière séance clôturée ici (toast avec « Modifier »). */
  lastClosed: ClosedSessionNotice | null;
  /** Séance dont `closeBilling` parle (lu à l'ouverture du panneau de clôture, M15-22). */
  closeBillingSessionId: string | null;
  /** Tarif, prestation par défaut et modes acceptés, pour les deux cases du panneau de clôture. */
  closeBilling: Loadable<CloseBillingContext>;
  /** « Noter » de l'onglet Séance : texte à mettre dans le bloc de saisie (l'en-tête le relaie). */
  prefillRequest: { text: string; seq: number } | null;
}

const initialState: PatientShellState = {
  patientId: null,
  patient: null,
  currentSession: null,
  lastSession: null,
  tabs: {},
  status: 'idle',
  problem: null,
  actionProblem: null,
  revision: 0,
  firstEntry: 'unknown',
  firstSessionMonth: undefined,
  notedSessionId: null,
  noted: idle(),
  links: {},
  context: idle(),
  lastWrittenId: null,
  closeDraft: null,
  lastClosed: null,
  closeBillingSessionId: null,
  closeBilling: idle(),
  prefillRequest: null,
};

/** Séance courante de l'API → (en cours, dernière) ; l'accueil ne compte ni pour l'un ni pour l'autre. */
function split(
  session: ShellSession | null,
): Pick<PatientShellState, 'currentSession' | 'lastSession'> {
  return {
    currentSession: isOpen(session) ? session : null,
    lastSession: isClosed(session) ? session : null,
  };
}

/**
 * Le dossier ouvert (B2, fiche 00 §2, handbook §6.2 et §7) : patient de l'en-tête, séance en cours
 * ou dernière séance, actions de séance, et la mémoire des onglets. Fourni par la page du shell
 * (/patients/:id) : les onglets l'injectent (index.ts) et y rangent leur état pour le retrouver
 * quand on revient ; il disparaît quand on quitte le dossier. Après une écriture, la séance vient
 * de la réponse du serveur (ou est relue), rien n'est recalculé localement.
 * UX-S3 : tant qu'une séance est ouverte, le store tient aussi ce que l'onglet Séance et le
 * panneau de clôture montrent (entrées notées, phrases de lien, séance précédente, rappels), relu
 * après chaque écriture ; le brouillon de clôture et la dernière séance clôturée.
 */
export const PatientShellStore = signalStore(
  withState(initialState),
  withComputed((store, prefs = inject(PreferencesStore)) => ({
    busy: computed(() => store.status() === 'saving'),
    /**
     * Patient archivé (archivedAt de GET /api/patients/{id}) : le Profil 360 passe en lecture seule
     * et « Ajouter au profil » n'est pas posé (fiche 30, G Q55). Faux tant que le dossier n'est pas lu.
     */
    archived: computed(() => store.patient()?.archived === true),
    /**
     * « suivi·e depuis » de l'en-tête (UX-G2c) : followedSince du dossier (follow_up.since, sinon
     * création), seulement si aucune séance ne le précède d'un mois ou plus. Un dossier créé après
     * ses séances (reprise d'un suivi) dirait sinon « depuis novembre 2026 » au-dessus d'une page
     * qui montre des séances de 2025 : la mention est retirée plutôt que contredite. Rien tant que
     * les séances ne sont pas lues (pas de date que la lecture viendrait démentir).
     */
    followedSince: computed(() => {
      const since = store.patient()?.followedSince ?? null;
      const first = store.firstSessionMonth();
      if (!since || first === undefined) return null;
      return first === null || since.slice(0, 7) <= first ? since : null;
    }),
    /** Durée proposée à la clôture : préférence sessions.defaultDurationMin (60 par défaut). */
    defaultDurationMin: computed(() => prefs.defaultDurationMin()),
    /**
     * Durée prévue de la séance (proposition 04b) : followUp.durationMin du dossier (fiche 16),
     * sinon la préférence du compte.
     */
    plannedDurationMin: computed(
      () => store.patient()?.plannedDurationMin ?? prefs.defaultDurationMin(),
    ),
    /** Nombre d'entrées notées pendant la séance ouverte ; null tant qu'elles ne sont pas lues. */
    notedCount: computed(() => store.noted().data?.length ?? null),
  })),
  withMethods((store, api = inject(PatientShellApi)) => {
    /** Relit la séance courante (après un 409, un contact) ; un échec garde l'affichage. */
    async function refreshSession(): Promise<void> {
      const id = store.patientId();
      if (!id) return;
      try {
        const session = await api.current(id);
        if (store.patientId() === id) patchState(store, split(session));
      } catch {
        // L'en-tête garde la séance connue ; le problème de l'action est déjà affiché.
      }
    }

    /**
     * Le dossier a-t-il une entrée saisie ? Lu seulement pour un dossier neuf (aucune séance, ou
     * l'accueil seul) et relu après chaque écriture tant que la réponse est « non ». Un échec laisse
     * unknown : pas d'indice plutôt qu'un indice faux.
     */
    async function checkFirstEntry(): Promise<void> {
      const id = store.patientId();
      if (!id) return;
      try {
        const has = await api.hasEntries(id);
        if (store.patientId() === id) patchState(store, { firstEntry: has ? 'done' : 'pending' });
      } catch {
        if (store.patientId() === id) patchState(store, { firstEntry: 'unknown' });
      }
    }

    /**
     * Mois de la première séance (résumé de la chronologie). Un échec garde la valeur connue :
     * jamais lue, la mention reste absente ; déjà lue, elle ne change pas.
     */
    async function checkFirstSession(): Promise<void> {
      const id = store.patientId();
      if (!id) return;
      try {
        const month = await api.firstSessionMonth(id);
        if (store.patientId() === id) patchState(store, { firstSessionMonth: month });
      } catch {
        // Pas de date de suivi plutôt qu'une date que les séances pourraient démentir.
      }
    }

    /** La phrase de lien d'une entrée notée, lue une fois (relue après une écriture si demandé). */
    async function readLink(entryId: string, sessionId: string): Promise<void> {
      const previous = store.links()[entryId];
      patchState(store, {
        links: {
          ...store.links(),
          [entryId]: {
            status: 'loading',
            sentence: previous?.sentence ?? null,
            count: previous?.count ?? 0,
          },
        },
      });
      let next: LinkSentenceState;
      try {
        const link = await api.linkSentence(entryId);
        next = { status: 'loaded', sentence: link?.sentence ?? null, count: link?.count ?? 0 };
      } catch {
        next = {
          status: 'error',
          sentence: previous?.sentence ?? null,
          count: previous?.count ?? 0,
        };
      }
      if (store.notedSessionId() !== sessionId) return;
      patchState(store, { links: { ...store.links(), [entryId]: next } });
    }

    /**
     * « Noté pendant cette séance » : la chronologie filtrée sur la séance ouverte, puis la phrase
     * de lien des entrées qui en ont un (relue quand le nombre de liens a changé). Une liste déjà
     * lue reste affichée pendant la relecture ; une réponse pour une autre séance est ignorée.
     */
    async function readNoted(): Promise<void> {
      const patientId = store.patientId();
      const session = store.currentSession();
      if (!patientId || !session) return;
      if (store.notedSessionId() !== session.id) {
        patchState(store, {
          notedSessionId: session.id,
          noted: idle(),
          links: {},
          context: idle(),
          lastWrittenId: null,
        });
      }
      patchState(store, { noted: loading(store.noted()) });
      try {
        const entries = await api.sessionEntries(patientId, session.id);
        if (store.notedSessionId() !== session.id) return;
        patchState(store, { noted: loaded(entries) });
        for (const entry of entries) {
          const known = store.links()[entry.id];
          if (entry.linkCount > 0 && (!known || known.count !== entry.linkCount)) {
            void readLink(entry.id, session.id);
          }
        }
      } catch (error) {
        if (store.notedSessionId() === session.id) {
          patchState(store, { noted: failed(asProblem(error), store.noted()) });
        }
      }
    }

    /** Lance une action de séance ; true si elle a abouti, sinon le problème est dans actionProblem. */
    /**
     * Après une écriture : la séance précédente (son compte rendu a pu être corrigé), les rappels
     * de la vue d'ensemble (un médicament, une situation notés pendant la séance) et le vocabulaire
     * des émotions (une émotion personnalisée a pu être créée en notant) sont relus en silence, le
     * contexte affiché restant en place. Un échec laisse l'ancien contexte. Rien tant que le
     * contexte n'a pas été lu (l'onglet le lira entier).
     */
    async function refreshContext(): Promise<void> {
      const patientId = store.patientId();
      const session = store.currentSession();
      const current = store.context();
      if (!patientId || !session || current.status !== 'loaded' || !current.data) return;
      try {
        const [previous, reminders, emotionLabels] = await Promise.all([
          api.previousSession(patientId, session.id),
          api.reminders(patientId),
          api.emotionLabels(),
        ]);
        const latest = store.context();
        if (store.notedSessionId() !== session.id || latest.status !== 'loaded' || !latest.data) {
          return;
        }
        patchState(store, { context: loaded({ previous, reminders, emotionLabels }) });
      } catch {
        // Relecture silencieuse : l'ancien contexte reste affiché.
      }
    }

    /**
     * Facturation choisie au panneau, après la clôture (L5.5 : aucun champ sur la clôture). Case
     * décochée → POST …/billable-sessions/{id}/dismiss. « Réglée en séance » → POST /api/invoices
     * avec la séance, puis POST …/issue avec expectedNumber = nextNumberPreview du brouillon et
     * alreadyPaid (mode, jour de Paris) ; sur 409 INVOICE_NUMBER_CHANGED, une seconde émission avec
     * le nextNumber du problème. Si l'émission échoue encore, le brouillon est supprimé pour que la
     * séance revienne dans « À facturer » ; si la suppression échoue aussi, la séance reste dans un
     * brouillon (`draft`). null si tout a abouti.
     */
    async function settleBilling(
      patientId: string,
      sessionId: string,
      billing: CloseBilling,
    ): Promise<BillingFailure | null> {
      if (!billing.paidMode) {
        if (billing.billable) return null;
        try {
          await api.dismissBillable(sessionId);
          return null;
        } catch {
          return 'billable';
        }
      }
      let draft: { id: string; nextNumber: string | null };
      try {
        draft = await api.createSessionInvoice(patientId, sessionId);
      } catch {
        return 'billable';
      }
      const mode = billing.paidMode;
      const issue = (expected: string) => api.issuePaid(draft.id, expected, mode, parisToday());
      try {
        if (!draft.nextNumber) throw new Error('nextNumberPreview absent');
        try {
          await issue(draft.nextNumber);
        } catch (error) {
          const problem = asProblem(error);
          const next = problem.extra?.['nextNumber'];
          if (problem.code !== 'INVOICE_NUMBER_CHANGED' || typeof next !== 'string' || !next) {
            throw error;
          }
          await issue(next);
        }
        return null;
      } catch {
        try {
          await api.deleteDraft(draft.id);
          return 'billable';
        } catch {
          return 'draft';
        }
      }
    }

    async function act(action: () => Promise<void>): Promise<boolean> {
      const id = store.patientId();
      patchState(store, { status: 'saving', actionProblem: null });
      try {
        await action();
        if (store.patientId() === id) {
          patchState(store, { status: 'idle', revision: store.revision() + 1 });
          void checkFirstSession();
        }
        return true;
      } catch (error) {
        if (store.patientId() !== id) return false;
        const problem = asProblem(error);
        patchState(store, { status: 'idle', actionProblem: problem });
        // Conflit : la séance a changé ailleurs (autre onglet du navigateur) ; on relit.
        if (problem.status === 409) await refreshSession();
        return false;
      }
    }

    return {
      /**
       * GET /api/patients/{id}, GET …/sessions/current et le résumé mensuel de la chronologie
       * (mois de la première séance) en parallèle. Un autre dossier efface tout,
       * mémoire des onglets comprise ; le même dossier (Réessayer) garde ce qui est affiché.
       */
      async load(id: string): Promise<void> {
        if (store.patientId() !== id) {
          patchState(store, { ...initialState, patientId: id, revision: store.revision() });
        }
        patchState(store, { status: 'loading', problem: null, actionProblem: null });
        try {
          // Le mois de la première séance est lu avec le dossier : l'en-tête s'affiche une fois,
          // sans ligne « suivi·e depuis » qui apparaîtrait ou disparaîtrait ensuite (la timeline
          // mesure sa hauteur sous l'en-tête). Son échec n'empêche pas d'ouvrir le dossier.
          const [patient, session, firstSessionMonth] = await Promise.all([
            api.patient(id),
            api.current(id),
            api.firstSessionMonth(id).catch(() => store.firstSessionMonth()),
          ]);
          if (store.patientId() !== id) return;
          patchState(store, { patient, ...split(session), firstSessionMonth, status: 'idle' });
          if (!session || session.kind === 'intake') void checkFirstEntry();
          if (isOpen(session)) void readNoted();
        } catch (error) {
          if (store.patientId() !== id) return;
          patchState(store, { status: 'error', problem: asProblem(error) });
        }
      },

      refreshSession,

      /**
       * Attend que l'API connaisse une séance pour ce dossier : la séance d'accueil est créée en
       * différé après le patient, et tant qu'elle manque, POST …/entries répond 422
       * SESSION_REQUIRED. Quelques relectures de GET …/sessions/current espacées, bornées ; true dès
       * qu'une séance (accueil compris) existe, false sinon (l'éditeur dira alors quoi faire).
       */
      async waitForSession(attempts = 6, delayMs = 500): Promise<boolean> {
        const id = store.patientId();
        if (!id) return false;
        for (let attempt = 0; attempt < attempts; attempt++) {
          let session: ShellSession | null;
          try {
            session = await api.current(id);
          } catch {
            return false;
          }
          if (store.patientId() !== id) return false;
          patchState(store, split(session));
          if (session) return true;
          if (attempt < attempts - 1) await new Promise((resolve) => setTimeout(resolve, delayMs));
        }
        return false;
      },

      /**
       * POST …/sessions/start : l'en-tête passe « en cours » avec la réponse, sans rechargement.
       * Modalité : celle du suivi (fiche 16), présentiel à défaut. Les entrées de la séance (aucune
       * encore) sont lues pour que l'onglet Séance s'ouvre sur un état connu.
       */
      startSession(modality?: SessionModality): Promise<boolean> {
        const id = store.patientId();
        const patient = store.patient();
        if (!id || !patient || store.currentSession()) return Promise.resolve(false);
        return act(async () => {
          const session = await api.start(id, modality ?? patient.sessionModality);
          if (store.patientId() === id) {
            patchState(store, { currentSession: session, lastClosed: null, prefillRequest: null });
            void readNoted();
          }
        });
      },

      /**
       * POST /api/sessions/{id}/close, durée par défaut des préférences : la séance en cours
       * devient la dernière séance (réponse du serveur) ; le brouillon de clôture est effacé et la
       * séance clôturée gardée pour le toast. 422 → actionProblem pour le formulaire. `billing`
       * (M15-22) : les cases du panneau, jouées après la clôture réussie ; le corps de la clôture ne
       * change pas.
       */
      async closeSession(
        input: CloseSessionInput = {},
        billing: CloseBilling | null = null,
      ): Promise<boolean> {
        const session = store.currentSession();
        if (!session) return false;
        const id = store.patientId();
        const summary = input.summary?.trim() || undefined;
        const body: CloseSessionInput = {
          durationMin: input.durationMin ?? store.defaultDurationMin(),
          summary,
        };
        const ok = await act(async () => {
          const closed = await api.close(session.id, body);
          if (store.patientId() === id) {
            patchState(store, {
              currentSession: null,
              lastSession: closed,
              closeDraft: null,
              lastClosed: { session: closed, withSummary: !!summary, billingFailed: null },
              prefillRequest: null,
            });
          }
        });
        // M15-22 : la facturation se joue après la clôture réussie, jamais à sa place ; cases dans
        // leur état par défaut (cochée, non réglée) : aucun appel de plus. Un échec ne défait pas la
        // clôture : la page le dit par un toast d'avertissement.
        if (!ok || !id || !billing || !isBillableSession(session)) return ok;
        if (billing.billable && !billing.paidMode) return ok;
        patchState(store, { status: 'saving' });
        const failure = await settleBilling(id, session.id, billing);
        if (store.patientId() === id) {
          const notice = store.lastClosed();
          patchState(store, {
            status: 'idle',
            lastClosed: notice && failure ? { ...notice, billingFailed: failure } : notice,
          });
        }
        return ok;
      },

      /**
       * Les deux cases de facturation du panneau de clôture (fiche 38, Points d'entrée 2) : tarif,
       * prestation par défaut et modes acceptés, lus à l'ouverture pour la séance ouverte (une
       * séance ordinaire seulement : ni accueil ni contact). `force` pour Réessayer.
       */
      async loadCloseBilling(force = false): Promise<void> {
        const patientId = store.patientId();
        const session = store.currentSession();
        if (!patientId || !session || !isBillableSession(session)) return;
        if (store.closeBillingSessionId() !== session.id) {
          patchState(store, { closeBillingSessionId: session.id, closeBilling: idle() });
        }
        const status = store.closeBilling().status;
        if (!force && (status === 'loading' || status === 'loaded')) return;
        patchState(store, { closeBilling: loading(store.closeBilling()) });
        try {
          const context = await api.closeBilling(patientId);
          if (store.closeBillingSessionId() !== session.id) return;
          patchState(store, { closeBilling: loaded(context) });
        } catch (error) {
          if (store.closeBillingSessionId() === session.id) {
            patchState(store, { closeBilling: failed(asProblem(error), store.closeBilling()) });
          }
        }
      },

      /** POST …/sessions/contact (contact hors rendez-vous déjà clôturé), puis relit la séance. */
      contactSession(input: ContactInput): Promise<boolean> {
        const id = store.patientId();
        if (!id) return Promise.resolve(false);
        return act(async () => {
          await api.contact(id, input);
          await refreshSession();
        });
      },

      /**
       * Une écriture a abouti hors du store (éditeur d'entrée, éditeur de lien, bloc de saisie,
       * depuis le shell ou depuis un onglet) : les projections se relisent, dont « Noté pendant
       * cette séance ». La séance de l'en-tête est relue aussi : l'entrée écrite a pu être une
       * séance (créée, ou corrigée : modalité, durée). `entryId` : l'entrée créée, dont la ligne
       * sera surlignée dans l'onglet Séance.
       */
      noteWrite(entryId: string | null = null): void {
        patchState(store, { revision: store.revision() + 1, lastWrittenId: entryId });
        void refreshSession();
        if (store.firstEntry() === 'pending') void checkFirstEntry();
        // Une séance ou un contact saisi à une date passée peut avancer la première séance.
        void checkFirstSession();
        if (store.currentSession()) {
          void readNoted();
          void refreshContext();
        }
      },

      /** Relit « Noté pendant cette séance » (Réessayer). */
      refreshNoted(): Promise<void> {
        return readNoted();
      },

      /**
       * Le contexte de l'onglet Séance (séance précédente, rappels de la vue d'ensemble, vocabulaire
       * des émotions), lu une fois par séance ouverte, puis relu en partie après chaque écriture
       * (noteWrite) ; `force` pour Réessayer. Les trois lectures
       * partent ensemble ; l'échec de l'une met le bloc en erreur (l'onglet le dit, Réessayer relit).
       */
      async loadContext(force = false): Promise<void> {
        const patientId = store.patientId();
        const session = store.currentSession();
        if (!patientId || !session) return;
        if (store.notedSessionId() !== session.id) void readNoted();
        const status = store.context().status;
        if (!force && (status === 'loading' || status === 'loaded')) return;
        patchState(store, { context: loading(store.context()) });
        try {
          const [previous, reminders, emotionLabels] = await Promise.all([
            api.previousSession(patientId, session.id),
            api.reminders(patientId),
            api.emotionLabels(),
          ]);
          if (store.notedSessionId() !== session.id) return;
          patchState(store, { context: loaded({ previous, reminders, emotionLabels }) });
        } catch (error) {
          if (store.notedSessionId() === session.id) {
            patchState(store, { context: failed(asProblem(error), store.context()) });
          }
        }
      },

      /** La ligne surlignée l'a été (2 s) : on l'oublie. */
      clearLastWritten(): void {
        patchState(store, { lastWrittenId: null });
      },

      /** Brouillon du panneau de clôture (Échap ou voile) ; null l'efface. */
      keepCloseDraft(draft: CloseDraft | null): void {
        patchState(store, { closeDraft: draft });
      },

      /** Le toast de clôture est parti : la séance clôturée n'a plus à être rappelée. */
      clearLastClosed(): void {
        patchState(store, { lastClosed: null });
      },

      /** « Noter » d'un point prévu : le bloc de saisie (dans l'en-tête) reçoit ce texte. */
      requestPrefill(text: string): void {
        patchState(store, {
          prefillRequest: { text, seq: (store.prefillRequest()?.seq ?? 0) + 1 },
        });
      },

      /** Le bloc a reçu le texte : la demande est consommée (sinon la séance suivante la rejouerait). */
      clearPrefill(): void {
        patchState(store, { prefillRequest: null });
      },

      /** Efface le problème de la dernière action (dialogue fermé, nouvelle saisie). */
      clearActionProblem(): void {
        patchState(store, { actionProblem: null });
      },

      /** Range l'état d'un onglet (filtres, zoom, position) pour le retrouver au retour. */
      rememberTab<T>(tab: ShellTab, state: T): void {
        patchState(store, { tabs: { ...store.tabs(), [tab]: state } });
      },

      /** L'état rangé par l'onglet, ou undefined à la première visite. */
      recallTab<T>(tab: ShellTab): T | undefined {
        return store.tabs()[tab] as T | undefined;
      },
    };
  }),
);

export type PatientShellStore = InstanceType<typeof PatientShellStore>;
