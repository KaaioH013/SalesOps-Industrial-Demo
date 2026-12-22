import Link from "next/link";

export default function NotFound() {
  return (
    <div className="flex min-h-[60vh] flex-col items-center justify-center px-6 text-center">
      <h1 className="text-xl font-semibold text-ink">Página não encontrada</h1>
      <p className="mt-2 max-w-md text-sm leading-6 text-ink-muted">
        O registro não existe ou não está disponível para o seu perfil.
      </p>
      <Link className="so-btn so-btn-primary mt-6 h-10 px-4" href="/dashboard">
        Voltar ao dashboard
      </Link>
    </div>
  );
}
