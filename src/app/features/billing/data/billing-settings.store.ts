import { computed, inject } from '@angular/core';
import { patchState, signalStore, withComputed, withMethods, withState } from '@ngrx/signals';

import { ApiProblem, asProblem } from '../../../core/http';
import { failed, idle, Loadable, loaded, loading } from '../../../shared/util';
import { BillingSettingsApi } from './billing-settings.api';
import {
  BillingService,
  BillingServiceInput,
  BillingServicePatch,
  BillingSettings,
  BillingSettingsInput,
} from './billing-settings.model';

interface BillingSettingsState {
  settings: Loadable<BillingSettings>;
  services: Loadable<BillingService[]>;
  /** Enregistrement de la page en cours (barre d'enregistrement). */
  saving: boolean;
}

const initialState: BillingSettingsState = {
  settings: idle(),
  services: idle(),
  saving: false,
};

/**
 * Réglages de facturation et prestations (fiche 39). Une instance pour l'application : la page, le
 * panneau d'une prestation et le dialogue de l'IBAN (ouverts dans l'overlay, hors de l'arbre de la
 * page) la partagent ; la page la recharge à chaque ouverture. Après chaque écriture, ce qui a été
 * écrit est relu (réponse du PUT des réglages, GET après l'IBAN et après chaque prestation), jamais
 * recalculé ici. Chaque écriture rend null en cas de succès, l'ApiProblem sinon : l'écran l'affiche
 * sur le champ ou dans le panneau concerné.
 */
export const BillingSettingsStore = signalStore(
  { providedIn: 'root' },
  withState(initialState),
  withComputed(({ settings, services }) => ({
    current: computed(() => settings().data),
    serviceList: computed(() => services().data ?? []),
  })),
  withMethods((store, api = inject(BillingSettingsApi)) => {
    async function reloadSettings(): Promise<void> {
      patchState(store, { settings: loading(store.settings()) });
      try {
        patchState(store, { settings: loaded(await api.load()) });
      } catch (error) {
        patchState(store, { settings: failed(asProblem(error), store.settings()) });
      }
    }

    async function reloadServices(): Promise<void> {
      patchState(store, { services: loading(store.services()) });
      try {
        patchState(store, { services: loaded(await api.listServices()) });
      } catch (error) {
        patchState(store, { services: failed(asProblem(error), store.services()) });
      }
    }

    /** Écriture d'une prestation, puis relecture de la liste. */
    async function writeService(write: () => Promise<unknown>): Promise<ApiProblem | null> {
      try {
        await write();
      } catch (error) {
        return asProblem(error);
      }
      await reloadServices();
      return null;
    }

    return {
      /** Ouverture de la page : réglages et prestations, sans donnée d'une visite précédente. */
      async load(): Promise<void> {
        patchState(store, { settings: loading(), services: loading() });
        await Promise.all([reloadSettings(), reloadServices()]);
      },
      reloadSettings,
      reloadServices,

      /** PUT : remplace tout ; les réglages relus par le serveur deviennent la référence. */
      async save(input: BillingSettingsInput): Promise<ApiProblem | null> {
        patchState(store, { saving: true });
        try {
          patchState(store, { settings: loaded(await api.save(input)), saving: false });
          return null;
        } catch (error) {
          patchState(store, { saving: false });
          return asProblem(error);
        }
      },

      /** IBAN : 204, puis relecture (ibanLast4) ; jamais gardé ici. */
      async saveIban(iban: string, currentPassword: string): Promise<ApiProblem | null> {
        try {
          await api.saveIban(iban, currentPassword);
        } catch (error) {
          return asProblem(error);
        }
        await reloadSettings();
        return null;
      },

      async removeIban(currentPassword: string): Promise<ApiProblem | null> {
        try {
          await api.removeIban(currentPassword);
        } catch (error) {
          return asProblem(error);
        }
        await reloadSettings();
        return null;
      },

      createService(input: BillingServiceInput): Promise<ApiProblem | null> {
        return writeService(() => api.createService(input));
      },

      updateService(id: string, patch: BillingServicePatch): Promise<ApiProblem | null> {
        return writeService(() => api.updateService(id, patch));
      },

      /** Bouton radio « Par défaut » : la prestation devient celle par défaut. */
      makeDefault(id: string): Promise<ApiProblem | null> {
        return writeService(() => api.updateService(id, { isDefault: true }));
      },

      archiveService(id: string): Promise<ApiProblem | null> {
        return writeService(() => api.archiveService(id));
      },
    };
  }),
);
