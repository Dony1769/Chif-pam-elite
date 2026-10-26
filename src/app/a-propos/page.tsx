import type { Metadata } from "next";
import Link from "next/link";
import Shell from "../guides/_ui/Shell";

export const metadata: Metadata = {
  title: "À propos de ChifPam",
  description: "ChifPam est une plateforme francophone de jeux en ligne et de défis, qui héberge FC Career 27, un jeu de carrière de football gratuit dans le navigateur.",
  alternates: { canonical: "/a-propos" },
};

export default function AboutPage() {
  return (
    <Shell>
      <h1>À propos de ChifPam</h1>
      <p>ChifPam est une plateforme francophone de jeux en ligne et de défis communautaires. Notre objectif : proposer des expériences claires, équitables et accessibles depuis un simple navigateur, sans installation.</p>
      <h2>FC Career 27</h2>
      <p>Notre projet phare est FC Career 27, un jeu de carrière de football gratuit. Tu peux créer ton joueur et suivre sa carrière semaine après semaine, ou diriger un club comme manager. Les matchs sont simulés possession par possession, les transferts et les contrats sont négociables, et la vie du joueur (argent, immobilier, famille) influence ses performances.</p>
      <p>Le jeu est conçu pour tourner sur mobile comme sur ordinateur. Les sauvegardes sont conservées dans ton navigateur : nous ne les réinitialisons jamais sans ton accord.</p>
      <h2>Nos principes</h2>
      <p>Transparence sur le fonctionnement des jeux, respect de la vie privée, fonctionnalités réservées aux adultes lorsque la loi l&apos;exige, et contenus éditoriaux écrits pour être utiles aux joueurs. Consulte nos <Link href="/guides">guides</Link> pour en savoir plus sur le jeu.</p>
      <h2>Nous contacter</h2>
      <p>Une question, une suggestion, un bug ? Rends-toi sur la page <Link href="/contact">contact</Link>.</p>
    </Shell>
  );
}
