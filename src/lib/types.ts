/*
 * Schéma Supabase (RLS actif : chaque requête ne renvoie que ce que
 * l'utilisateur connecté a le droit de voir).
 *
 *   stations     (id, nom, localisation, etat)
 *   capteurs     (id, station_id → stations.id, type, unite)
 *   mesures      (id, capteur_id → capteurs.id, valeur, horodatage)
 *   utilisateurs (id = auth.users.id, email, role, station_id)  -- station_id NULL pour direction/operateur
 *   alertes      (id, station_id, capteur_id, niveau, message, horodatage, resolue)
 */

// Les identifiants peuvent être des entiers ou des uuid selon la table.
export type Id = number | string;

export type Role = "client" | "direction" | "operateur";

export const ROLES: readonly Role[] = ["client", "direction", "operateur"];

export type TypeCapteur = "pression" | "temperature" | "debit" | "niveau";

export type Station = {
  id: Id;
  nom: string;
  localisation: string | null;
  etat: string;
};

export type Capteur = {
  id: Id;
  station_id: Id;
  type: TypeCapteur;
  unite: string | null;
};

export type Mesure = {
  id: Id;
  capteur_id: Id;
  valeur: number;
  horodatage: string;
};

/** Mesure jointe à son capteur (select "…, capteurs(…)"). */
export type MesureAvecCapteur = Mesure & {
  capteurs: Pick<Capteur, "station_id" | "type" | "unite"> | null;
};

export type Utilisateur = {
  id: string;
  email: string;
  role: Role;
  station_id: Id | null;
};

export type Alerte = {
  id: Id;
  station_id: Id;
  capteur_id: Id | null;
  niveau: string;
  message: string;
  horodatage: string;
  resolue: boolean;
};
