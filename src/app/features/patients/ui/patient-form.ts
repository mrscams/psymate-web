import {
  AbstractControl,
  NonNullableFormBuilder,
  ValidationErrors,
  ValidatorFn,
  Validators,
} from '@angular/forms';

import { ApiProblem, FieldProblem } from '../../../core/http';
import { PmValidators } from '../../../shared/forms';
import {
  BILLING_LIMITS,
  BillingFormValue,
  EMPTY_BILLING_FORM,
  parseEuros,
} from '../data/patient-billing.model';
import { NAME_MAX_LENGTH, PatientFormValue } from '../data/patient.model';

/** « À surveiller » coché exige une raison (fiche 16, contrat : flags[i].reason REQUIRED). */
/**
 * Longueur maximale vérifiée seulement si le champ a été modifié : un dossier ancien au nom plus
 * long reste modifiable tant que le nom ne change pas (G Q47 : pas de revalidation d'une valeur
 * inchangée).
 */
function maxLengthIfEdited(max: number): ValidatorFn {
  const check = PmValidators.maxLengthTrimmed(max);
  return (control) => (control.pristine ? null : check(control));
}

/**
 * Tarif saisi en euros (M15-21) : vide (le tarif par défaut s'applique), ou un montant lisible à deux
 * décimales au plus et supérieur à zéro. Le serveur reste juge du plafond (OUT_OF_RANGE).
 */
export function rateShape(control: AbstractControl): ValidationErrors | null {
  const value = String(control.value ?? '');
  if (value.trim() === '') return null;
  const cents = parseEuros(value);
  if (cents === null) return { rateFormat: true };
  return cents <= 0 ? { ratePositive: true } : null;
}

function watchReasonRequired(control: AbstractControl): ValidationErrors | null {
  const watch = control.parent?.get('watch')?.value === true;
  return watch && String(control.value ?? '').trim() === '' ? { required: true } : null;
}

/**
 * Formulaire réactif de la fiche 16 (shared/forms.applyProblem travaille sur un FormGroup) : les
 * règles de forme seulement (nom requis et ≤ 120, date passée, durée entière ; téléphone et e-mail
 * sont du texte libre au contrat) ; le serveur reste
 * juge (120 ans, pronom, tags).
 */
export function buildPatientForm(
  fb: NonNullableFormBuilder,
  initial: PatientFormValue,
  billing: BillingFormValue = EMPTY_BILLING_FORM,
) {
  const name = maxLengthIfEdited(NAME_MAX_LENGTH);
  return fb.group({
    displayName: [initial.displayName, [PmValidators.trimmedRequired, name]],
    firstName: [initial.firstName, [name]],
    lastName: [initial.lastName, [name]],
    birthDate: [initial.birthDate, [PmValidators.date, PmValidators.notFutureDate()]],
    pronoun: [initial.pronoun],
    phone: [initial.phone],
    email: [initial.email],
    context: fb.group({
      situation: [initial.context.situation],
      activity: [initial.context.activity],
      referredBy: [initial.context.referredBy],
      initialReason: [initial.context.initialReason],
      history: [initial.context.history],
    }),
    followUp: fb.group({
      since: [initial.followUp.since],
      rhythm: [initial.followUp.rhythm],
      modality: [initial.followUp.modality],
      durationMin: [initial.followUp.durationMin, [Validators.pattern(/^\d{1,3}$/)]],
      prescriber: [initial.followUp.prescriber],
    }),
    // Profil de facturation (M15-21) : envoyé par PUT …/billing-profile, jamais dans le PATCH.
    billing: fb.group({
      rate: [billing.rate, [rateShape]],
      addressLines: [
        billing.addressLines,
        [PmValidators.maxLengthTrimmed(BILLING_LIMITS.addressLines)],
      ],
      thirdPartyName: [
        billing.thirdPartyName,
        [PmValidators.maxLengthTrimmed(BILLING_LIMITS.thirdPartyName)],
      ],
      thirdPartyAddress: [
        billing.thirdPartyAddress,
        [PmValidators.maxLengthTrimmed(BILLING_LIMITS.thirdPartyAddress)],
      ],
    }),
    flags: fb.group({
      watch: [initial.flags.watch],
      watchReason: [initial.flags.watchReason, [watchReasonRequired]],
      risk: [initial.flags.risk],
      sharedCare: [initial.flags.sharedCare],
    }),
  });
}

export type PatientForm = ReturnType<typeof buildPatientForm>;

/**
 * Valeur saisie, telle que patient.model l'attend : pm-date-field et pm-month-field rendent la
 * date ISO (`yyyy-MM-dd`, `yyyy-MM`) ou null quand le champ est vide ; null redevient '' (non
 * renseigné). Le format envoyé à l'API ne change donc pas (date civile, sans fuseau).
 */
export function readPatientForm(form: PatientForm): PatientFormValue {
  // Le groupe billing (profil de facturation) ne fait pas partie de la fiche : lu à part.
  const value = form.getRawValue();
  const birthDate = value.birthDate as string | null;
  const since = value.followUp.since as string | null;
  return {
    displayName: value.displayName,
    firstName: value.firstName,
    lastName: value.lastName,
    birthDate: birthDate ?? '',
    pronoun: value.pronoun,
    phone: value.phone,
    email: value.email,
    context: value.context,
    followUp: { ...value.followUp, since: since ?? '' },
    flags: value.flags,
  };
}

/** Les quatre champs de facturation saisis (envoyés par PUT …/billing-profile). */
export function readBillingForm(form: PatientForm): BillingFormValue {
  return form.controls.billing.getRawValue();
}

/**
 * 422 de PUT …/billing-profile : ses champs (rate, addressLines…) vont sur le groupe billing du
 * formulaire, pour que le message s'affiche sous le champ et dans le résumé.
 */
export function toBillingFormProblem(problem: ApiProblem): ApiProblem {
  const errors = (problem.errors ?? []).map((error): FieldProblem => ({
    ...error,
    field: error.field ? `billing.${error.field}` : error.field,
  }));
  return { ...problem, errors };
}

/**
 * Champs d'un 422 du contrat → chemins du formulaire : flags[i].reason et flag.reason vont sur la
 * raison de « à surveiller » (seul drapeau à raison obligatoire) ; context et followUp restent
 * sur leur groupe. Les autres (tags[i]) restent tels quels et finissent dans le résumé.
 */
export function toFormProblem(problem: ApiProblem): ApiProblem {
  const errors = (problem.errors ?? []).map((error): FieldProblem => ({
    ...error,
    field: /^flags?(\[\d+\])?\.reason$/.test(error.field) ? 'flags.watchReason' : error.field,
  }));
  return { ...problem, errors };
}
