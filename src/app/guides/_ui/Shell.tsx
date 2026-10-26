import Link from "next/link";
import "../guides.css";

export default function Shell({ children }: { children: React.ReactNode }) {
  return (
    <div className="gd">
      <header className="gd__bar">
        <Link href="/">ChifPam</Link>
        <nav aria-label="Navigation">
          <Link href="/fc-career">FC Career 27</Link>
          <Link href="/guides">Guides</Link>
          <Link href="/a-propos">À propos</Link>
          <Link href="/contact">Contact</Link>
        </nav>
      </header>
      <main className="gd__wrap">{children}</main>
      <footer className="gd__foot">
        <span>© {new Date().getFullYear()} ChifPam</span>
        <Link href="/legal/conditions">Conditions</Link>
        <Link href="/legal/confidentialite">Confidentialité</Link>
        <Link href="/legal/mention-legales">Mentions légales</Link>
      </footer>
    </div>
  );
}
