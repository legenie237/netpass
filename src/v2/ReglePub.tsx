// 20/12 : règle Netpass affichée aux vendeurs, distributeurs et revendeurs (et sur la page de connexion)
export const TEXTE_REGLE_PUB =
  'Toute publicité sur les réseaux sociaux est interdite. La personne concernée se verra retirer définitivement ses droits et sera bloquée de l’application Geny.';

export function ReglePub({ className = '' }: { className?: string }) {
  return (
    <div role="alert" className={`np-regle-pub rounded-2xl border border-red-300 bg-red-50 text-red-900 px-4 py-3 flex gap-3 items-start ${className}`}>
      <span aria-hidden="true" className="text-[20px] leading-none">⛔</span>
      <p className="m-0 text-[13.5px] leading-snug">
        <b>Interdit : publicité sur les réseaux sociaux.</b> {TEXTE_REGLE_PUB}
      </p>
    </div>
  );
}
