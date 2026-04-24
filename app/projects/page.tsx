import { supabaseServer } from "@/lib/supabase";

export const revalidate = 60;

export default async function ProjectsPage() {
  const sb = supabaseServer();
  const { data: projects } = await sb
    .from("projects")
    .select("*")
    .order("updated_at", { ascending: false });

  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-bold">Projets</h1>
      <p className="text-sm text-neutral-400">
        Groupage manuel de repos + sessions sous un même projet (perso, pro, claude…).
        À enrichir directement dans Supabase ou via l'app à venir.
      </p>

      {(projects?.length ?? 0) === 0 ? (
        <div className="rounded border border-neutral-800 bg-neutral-950 p-8 text-center text-sm text-neutral-500">
          Aucun projet créé. Insère des lignes dans la table{" "}
          <code className="rounded bg-neutral-800 px-1">projects</code> via l'éditeur Supabase.
        </div>
      ) : (
        <div className="grid gap-3 md:grid-cols-2">
          {projects!.map((p: any) => (
            <div
              key={p.id}
              className="rounded border border-neutral-800 bg-neutral-950 p-4"
              style={p.color ? { borderLeftColor: p.color, borderLeftWidth: 4 } : {}}
            >
              <div className="flex items-center justify-between">
                <h3 className="font-bold">{p.name}</h3>
                <span className="rounded bg-neutral-800 px-1.5 py-0.5 text-xs">
                  {p.type}
                </span>
              </div>
              {p.description && (
                <p className="mt-2 text-sm text-neutral-400">{p.description}</p>
              )}
              <div className="mt-3 text-xs text-neutral-500">{p.status}</div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
