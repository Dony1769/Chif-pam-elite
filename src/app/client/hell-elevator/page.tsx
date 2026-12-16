import { redirect } from 'next/navigation';

/** Ancien jeu retiré : son règlement acceptait un gain calculé par le navigateur. */
export default function HellElevatorPage() {
  redirect('/client/arcade');
}
