"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import type { RealtimeChannel } from "@supabase/supabase-js";
import { supabase } from "@/lib/supabase";
import {
  ROLES,
  type Alerte,
  type Id,
  type Mesure,
  type MesureAvecCapteur,
  type Role,
  type Station,
  type TypeCapteur,
  type Utilisateur,
} from "@/lib/types";

// Le filtrage par rôle et par station est fait par les policies RLS côté base :
// les requêtes ci-dessous n'ajoutent aucun filtre de ce type. Le rôle sert
// uniquement à choisir les sections affichées.

const LIMITE_MESURES = 50;

// Types de capteurs affichés pour client et direction (l'opérateur voit tout).
const TYPES_PRESSION_TEMPERATURE: TypeCapteur[] = ["pression", "temperature"];

/**
 * Requête sur "mesures" jointe à "capteurs". Pour client et direction, filtre
 * d'affichage sur le type de capteur (pas de sécurité : la RLS s'en charge).
 * `!inner` est nécessaire pour que le filtre sur capteurs.type exclue les
 * mesures elles-mêmes, et pas seulement l'objet capteur joint.
 */
function requeteMesures(role: Role) {
  if (role === "operateur") {
    return supabase
      .from("mesures")
      .select("id, capteur_id, valeur, horodatage, capteurs(station_id, type, unite)");
  }
  return supabase
    .from("mesures")
    .select("id, capteur_id, valeur, horodatage, capteurs!inner(station_id, type, unite)")
    .in("capteurs.type", TYPES_PRESSION_TEMPERATURE);
}

const LIBELLES_TYPE: Record<TypeCapteur, string> = {
  pression: "Pression",
  temperature: "Température",
  debit: "Débit",
  niveau: "Niveau",
};

type Donnees = {
  email: string;
  role: Role;
  stations: Station[];
  mesures: MesureAvecCapteur[];
  alertes: Alerte[];
};

export default function DashboardPage() {
  const router = useRouter();
  const [donnees, setDonnees] = useState<Donnees | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);

  useEffect(() => {
    let annule = false;
    let canal: RealtimeChannel | null = null;

    async function charger() {
      // 1. Utilisateur connecté ? Sinon retour à la page de connexion.
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (annule) return;
      if (!user) {
        router.replace("/login");
        return;
      }

      // 2. Rôle de l'utilisateur (sa propre ligne dans "utilisateurs").
      const { data: profil, error: erreurProfil } = await supabase
        .from("utilisateurs")
        .select("role")
        .eq("id", user.id)
        .single<Pick<Utilisateur, "role">>();
      if (annule) return;
      if (erreurProfil || !profil) {
        // PGRST116 = 0 ligne renvoyée : la ligne n'existe pas ou la RLS la masque.
        setErreur(
          erreurProfil?.code === "PGRST116"
            ? `Aucune ligne visible dans « utilisateurs » pour l'id ${user.id} (ligne absente ou masquée par la RLS).`
            : `Lecture du profil impossible : ${erreurProfil?.message ?? "réponse vide"}` +
                (erreurProfil?.code ? ` [${erreurProfil.code}]` : ""),
        );
        return;
      }
      if (!ROLES.includes(profil.role)) {
        setErreur(`Rôle inconnu : « ${profil.role} ».`);
        return;
      }
      const role = profil.role;

      // 3. Données : requêtes sans filtre, la RLS limite les résultats.
      const [resStations, resMesures, resAlertes] = await Promise.all([
        supabase.from("stations").select("id, nom, localisation, etat").order("nom").returns<Station[]>(),
        requeteMesures(role)
          .order("horodatage", { ascending: false })
          .limit(LIMITE_MESURES)
          .returns<MesureAvecCapteur[]>(),
        role === "client"
          ? Promise.resolve({ data: [] as Alerte[], error: null })
          : supabase
              .from("alertes")
              .select("id, station_id, capteur_id, niveau, message, horodatage, resolue")
              .order("horodatage", { ascending: false })
              .returns<Alerte[]>(),
      ]);
      if (annule) return;

      const erreurRequete = resStations.error ?? resMesures.error ?? resAlertes.error;
      if (erreurRequete) {
        setErreur(`Erreur de chargement : ${erreurRequete.message}`);
        return;
      }

      setDonnees({
        email: user.email ?? "",
        role,
        stations: resStations.data ?? [],
        mesures: resMesures.data ?? [],
        alertes: resAlertes.data ?? [],
      });

      // 4. Temps réel : nouvelles lignes de "mesures", sans filtre (la RLS
      //    décide quelles insertions sont envoyées à cet utilisateur).
      //    Le payload ne contient pas le capteur : on relit la ligne avec le join
      //    (et le même filtre de type, qui écarte débit/niveau pour client et direction).
      canal = supabase
        .channel("mesures-temps-reel")
        .on<Mesure>(
          "postgres_changes",
          { event: "INSERT", schema: "public", table: "mesures" },
          async (payload) => {
            const { data: mesure } = await requeteMesures(role)
              .eq("id", payload.new.id)
              .maybeSingle<MesureAvecCapteur>();
            if (annule || !mesure) return;
            setDonnees((prec) =>
              prec && !prec.mesures.some((m) => m.id === mesure.id)
                ? { ...prec, mesures: [mesure, ...prec.mesures].slice(0, LIMITE_MESURES) }
                : prec,
            );
          },
        )
        .subscribe();
    }

    charger();

    // Déconnexion depuis un autre onglet → retour à /login.
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event) => {
      if (event === "SIGNED_OUT") router.replace("/login");
    });

    return () => {
      annule = true;
      subscription.unsubscribe();
      if (canal) supabase.removeChannel(canal);
    };
  }, [router]);

  async function seDeconnecter() {
    await supabase.auth.signOut();
    router.replace("/login");
  }

  if (erreur) {
    return (
      <Cadre>
        <p role="alert" className="text-red-600 dark:text-red-400">
          {erreur}
        </p>
        <button onClick={seDeconnecter} className="mt-6 text-sm underline">
          Se déconnecter
        </button>
      </Cadre>
    );
  }

  if (!donnees) {
    return (
      <Cadre>
        <p className="text-neutral-500">Chargement…</p>
      </Cadre>
    );
  }

  const { email, role, stations, mesures, alertes } = donnees;

  const estOperateur = role === "operateur";
  const afficherStations = !estOperateur;
  const afficherAlertes = role !== "client";
  const afficherColonneStation = role !== "client";

  const nomsStations = new Map(stations.map((s) => [String(s.id), s.nom]));
  const nomStation = (id: Id | undefined) =>
    id == null ? "—" : (nomsStations.get(String(id)) ?? String(id));

  return (
    <Cadre>
      <header className="flex flex-wrap items-baseline justify-between gap-4">
        <div>
          <h1 className="text-3xl font-semibold tracking-tight text-neutral-900 dark:text-neutral-50">
            Tableau de bord
          </h1>
          <p className="mt-1 text-sm text-neutral-500 dark:text-neutral-400">
            {email} · {role}
          </p>
        </div>
        <button onClick={seDeconnecter} className="text-sm underline">
          Se déconnecter
        </button>
      </header>

      {afficherStations && (
        <Section titre={stations.length > 1 ? "État des stations" : "État de la station"}>
          <ListeStations stations={stations} />
        </Section>
      )}

      <Section titre={estOperateur ? "Toutes les mesures" : "Mesures de pression et température"}>
        <TableMesures
          mesures={mesures}
          nomStation={afficherColonneStation ? nomStation : null}
        />
      </Section>

      {afficherAlertes && (
        <Section titre={estOperateur ? "Toutes les alertes" : "Alertes"}>
          <ListeAlertes
            alertes={alertes}
            nomStation={afficherColonneStation ? nomStation : null}
          />
        </Section>
      )}
    </Cadre>
  );
}

function Cadre({ children }: { children: React.ReactNode }) {
  return (
    <main className="flex-1 px-6 py-16 sm:px-8">
      <div className="mx-auto w-full max-w-4xl">{children}</div>
    </main>
  );
}

function Section({ titre, children }: { titre: string; children: React.ReactNode }) {
  return (
    <section className="mt-10">
      <h2 className="mb-3 text-sm font-medium uppercase tracking-[0.15em] text-neutral-500 dark:text-neutral-400">
        {titre}
      </h2>
      {children}
    </section>
  );
}

function formaterDate(iso: string) {
  return new Date(iso).toLocaleString("fr-FR");
}

function ListeStations({ stations }: { stations: Station[] }) {
  if (stations.length === 0) {
    return <p className="text-neutral-500">Aucune station accessible.</p>;
  }

  return (
    <ul className="space-y-2">
      {stations.map((s) => (
        <li
          key={s.id}
          className="flex flex-wrap items-baseline justify-between gap-2 rounded-md border border-neutral-200 px-4 py-3 text-sm dark:border-neutral-800"
        >
          <div>
            <p className="font-medium text-neutral-900 dark:text-neutral-50">{s.nom}</p>
            {s.localisation && (
              <p className="text-neutral-500 dark:text-neutral-400">{s.localisation}</p>
            )}
          </div>
          <p className="text-neutral-900 dark:text-neutral-50">{s.etat}</p>
        </li>
      ))}
    </ul>
  );
}

function TableMesures({
  mesures,
  nomStation,
}: {
  mesures: MesureAvecCapteur[];
  nomStation: ((id: Id | undefined) => string) | null;
}) {
  if (mesures.length === 0) {
    return <p className="text-neutral-500">Aucune mesure pour le moment.</p>;
  }

  return (
    <div className="overflow-x-auto">
      <table className="w-full text-left text-sm">
        <thead className="text-neutral-500 dark:text-neutral-400">
          <tr className="border-b border-neutral-200 dark:border-neutral-800">
            <th className="py-2 pr-4 font-medium">Horodatage</th>
            {nomStation && <th className="py-2 pr-4 font-medium">Station</th>}
            <th className="py-2 pr-4 font-medium">Type</th>
            <th className="py-2 text-right font-medium">Valeur</th>
          </tr>
        </thead>
        <tbody className="text-neutral-900 tabular-nums dark:text-neutral-100">
          {mesures.map((m) => (
            <tr key={m.id} className="border-b border-neutral-100 dark:border-neutral-900">
              <td className="py-2 pr-4">{formaterDate(m.horodatage)}</td>
              {nomStation && <td className="py-2 pr-4">{nomStation(m.capteurs?.station_id)}</td>}
              <td className="py-2 pr-4">
                {m.capteurs ? LIBELLES_TYPE[m.capteurs.type] ?? m.capteurs.type : "—"}
              </td>
              <td className="py-2 text-right">
                {m.valeur}
                {m.capteurs?.unite && ` ${m.capteurs.unite}`}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function ListeAlertes({
  alertes,
  nomStation,
}: {
  alertes: Alerte[];
  nomStation: ((id: Id | undefined) => string) | null;
}) {
  if (alertes.length === 0) {
    return <p className="text-neutral-500">Aucune alerte.</p>;
  }

  return (
    <ul className="space-y-2">
      {alertes.map((a) => (
        <li
          key={a.id}
          className={`rounded-md border px-4 py-3 text-sm ${
            a.resolue
              ? "border-neutral-200 opacity-60 dark:border-neutral-800"
              : "border-red-300 dark:border-red-900"
          }`}
        >
          <p className="text-neutral-900 dark:text-neutral-50">
            <span className="mr-2 font-medium uppercase">{a.niveau}</span>
            {a.message}
          </p>
          <p className="mt-1 text-neutral-500 dark:text-neutral-400">
            {formaterDate(a.horodatage)}
            {nomStation && ` · ${nomStation(a.station_id)}`}
            {" · "}
            {a.resolue ? "résolue" : "non résolue"}
          </p>
        </li>
      ))}
    </ul>
  );
}
