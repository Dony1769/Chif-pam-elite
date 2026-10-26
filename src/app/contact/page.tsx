import type { Metadata } from "next";
import Shell from "../guides/_ui/Shell";
import { SUPPORT_EMAIL } from "@/lib/site";

export const metadata: Metadata = {
  title: "Contact et support ChifPam",
  description: "Contacte l'équipe ChifPam pour une question, un bug ou une suggestion sur la plateforme ou sur FC Career 27.",
  alternates: { canonical: "/contact" },
};

export default function ContactPage() {
  return (
    <Shell>
      <h1>Contact et support</h1>
      <p>Pour toute question sur ChifPam ou FC Career 27, écris-nous à l&apos;adresse suivante : <b style={{ color: "var(--text)" }}>{SUPPORT_EMAIL}</b>.</p>
      <h2>Pour une réponse rapide</h2>
      <p>Précise ton appareil (téléphone, ordinateur), ton navigateur et décris ce qui s&apos;est passé. Pour un bug dans FC Career 27, indique à quel moment il apparaît (match, mercato, page « Ma vie »…). Nous répondons en général sous quelques jours.</p>
      <h2>Données personnelles</h2>
      <p>Pour exercer tes droits d&apos;accès, de rectification ou de suppression, écris à la même adresse. Plus de détails dans notre page de confidentialité.</p>
    </Shell>
  );
}
