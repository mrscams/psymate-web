import { computed, inject } from '@angular/core';
import { patchState, signalStore, withComputed, withMethods, withState } from '@ngrx/signals';

import { ApiProblem, asProblem } from '../../../core/http';
import { failed, idle, Loadable, loaded, loading } from '../../../shared/util';
import { BillableApi } from './billable.api';
import {
  BillableList,
  BillableSessionPatch,
  CreatedDraft,
  DismissedSession,
} from './billable.model';

/** Issue d'une écriture : la valeur servie, ou le problème (la liste est déjà relue). */
export type BillableOutcome<T = void> = { ok: true; value: T } | { ok: false; problem: ApiProblem };

interface BillableState {
  /** Séances à facturer, par patient (GET /api/billing/billable-sessions). */
  list: Loadable<BillableList>;
  /** Jour limite de la dernière lecture (`until`). */
  until: string | null;
  /** Séances écartées (GET …/dismissed), lues quand « Écartées » se déplie. */
  dismissed: Loadable<DismissedSession[]>;
  /** Une écriture est en cours (boutons inactifs, pas de double envoi). */
  busy: boolean;
}

const initialState: BillableState = {
  list: idle(),
  until: null,
  dismissed: idle(),
  busy: false,
};

/**
 * État serveur de « À facturer » (fiche 34). Fourni par la page. Après chaque écriture (lot,
 * brouillon d'un patient, ne pas facturer, remettre, tarif d'une séance), réussie ou refusée, la
 * liste est relue, et la liste des écartées si elle a été lue : rien n'est corrigé localement. Le
 * compteur de l'onglet (summary) est relu par la page, qui tient BillingSummaryStore.
 */
export const BillableStore = signalStore(
  withState(initialState),
  withComputed(({ list }) => ({
    groups: computed(() => list().data?.groups ?? []),
    dismissedCount: computed(() => list().data?.dismissedCount ?? 0),
  })),
  withMethods((store, api = inject(BillableApi)) => {
    let listTicket = 0;
    let dismissedTicket = 0;

    async function load(until: string): Promise<void> {
      const ticket = ++listTicket;
      // La liste précédente reste affichée (grisée) pendant la lecture, même pour un autre jour.
      patchState(store, { until, list: loading(store.list()) });
      try {
        const list = await api.list(until);
        if (ticket === listTicket) patchState(store, { list: loaded(list) });
      } catch (error) {
        if (ticket === listTicket) {
          patchState(store, { list: failed(asProblem(error), store.list()) });
        }
      }
    }

    async function reload(): Promise<void> {
      const until = store.until();
      if (until) await load(until);
    }

    async function loadDismissed(): Promise<void> {
      const ticket = ++dismissedTicket;
      patchState(store, { dismissed: loading(store.dismissed()) });
      try {
        const sessions = await api.dismissed();
        if (ticket === dismissedTicket) patchState(store, { dismissed: loaded(sessions) });
      } catch (error) {
        if (ticket === dismissedTicket) {
          patchState(store, { dismissed: failed(asProblem(error), store.dismissed()) });
        }
      }
    }

    /** Relecture après une écriture : la liste, et les écartées si elles ont été lues. */
    async function reread(): Promise<void> {
      const dismissedRead = store.dismissed().status !== 'idle';
      await Promise.all([reload(), dismissedRead ? loadDismissed() : Promise.resolve()]);
    }

    async function write<T>(run: () => Promise<T>): Promise<BillableOutcome<T>> {
      patchState(store, { busy: true });
      try {
        const value = await run();
        await reread();
        return { ok: true, value };
      } catch (error) {
        const problem = asProblem(error);
        await reread();
        return { ok: false, problem };
      } finally {
        patchState(store, { busy: false });
      }
    }

    return {
      load,
      reload,
      loadDismissed,

      /** « Créer n brouillons » : POST /api/invoices/batch, tout ou rien. */
      batch(sessionEntryIds: string[]): Promise<BillableOutcome<CreatedDraft[]>> {
        return write(() => api.batch(sessionEntryIds));
      },

      /** « Facturer » un groupe : POST /api/invoices ; rend l'identifiant du brouillon. */
      createDraft(patientId: string, sessionEntryIds: string[]): Promise<BillableOutcome<string>> {
        return write(() => api.createDraft(patientId, sessionEntryIds));
      },

      /** « Ne pas facturer ». */
      dismiss(sessionEntryId: string): Promise<BillableOutcome> {
        return write(() => api.dismiss(sessionEntryId));
      },

      /** « Remettre à facturer », ou « Annuler » du toast de « Ne pas facturer ». */
      restore(sessionEntryId: string): Promise<BillableOutcome> {
        return write(() => api.restore(sessionEntryId));
      },

      /** Tarif ou prestation d'une séance ; `{ amount: null, serviceId: null }` rend le calculé. */
      update(sessionEntryId: string, patch: BillableSessionPatch): Promise<BillableOutcome> {
        return write(async () => {
          await api.update(sessionEntryId, patch);
        });
      },
    };
  }),
);
