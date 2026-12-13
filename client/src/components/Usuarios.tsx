import {Campos,vazio,Perfil,Felicitacoes} from "./Perfil";
import {Chat} from "./Chat";
import { Catalogo, useCatalogo } from "./Catalogo";
import {
  Users,
  ClipboardCheck,
  Layers,
  Link2,
  Search,
  UserPlus,
} from "lucide-react";
import { GestaoPortal } from "./GestaoPortal";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "./ui/dialog";
import { useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
type Usuario = {
  aniversario?:string;
  id: string;
  nome: string;
  email: string;
  papel: "admin" | "usuario";
  ativo: boolean;
  versao: number;
  acessou: boolean;
  processos: number;
  contatos: number;
  solicitacoes: number;
};
export function Usuarios() {
  const [dados,mudar]=useState(vazio);
  const [email, setEmail] = useState(""),
    [nome, setNome] = useState(""),
    [portal, setPortal] = useState<Usuario | null>(null),
    [mensagem, setMensagem] = useState("");
  const q = useQuery<Usuario[]>({
    queryKey: ["/api/admin/usuarios"],
    staleTime: 0,
  });
  const atualizar = () =>
    queryClient.invalidateQueries({ queryKey: ["/api/admin/usuarios"] });
  const criar = useMutation({
    mutationFn: async () =>
      (await apiRequest("POST", "/api/admin/usuarios", { email, nome,...dados })).json(),
    onSuccess: () => {
      mudar(vazio);
      setEmail("");
      setNome("");
      atualizar();
    },
  });
  const alterar = useMutation({
    mutationFn: async (u: Usuario) =>
      (
        await apiRequest("PATCH", `/api/admin/usuarios/${u.id}`, {
          ativo: !u.ativo,
          versao: u.versao,
        })
      ).json(),
    onSuccess: atualizar,
  });
  const [aba, selecionar] = useState("Clientes"),
    [busca, buscar] = useState(""),
    [novo, mostrar] = useState(false);
  const catalogo = useCatalogo();
  const usuarios = q.data ?? [];
  const clientes = usuarios.filter((u) => u.papel === "usuario");
  const fila = catalogo.data?.fila ?? [];
  const total = fila.reduce((s, f) => s + Number(f.total), 0);
  const vinculos = clientes.reduce(
    (s, u) => s + Number(u.solicitacoes || 0),
    0,
  );
  const tabs = [
    ["Clientes", Users, clientes.length],
    ["Serviços", Layers, catalogo.data?.servicos?.length],
    ["Entregas", ClipboardCheck, total],
    ["Vínculos", Link2, vinculos],
  ] as const;
  const lista = usuarios.filter((u) =>
    aba === "Vínculos"
      ? u.solicitacoes > 0
      : aba === "Entregas"
        ? fila.some((f) => f.cliente_id === u.id)
        : [u.nome, u.email].some((x) =>
            x.toLowerCase().includes(busca.trim().toLowerCase()),
          ),
  );
  return (
    <section className="space-y-5 [overflow-wrap:anywhere]">
      <div className="rounded-2xl bg-gradient-to-r from-slate-900 to-cyan-900 p-5 sm:p-7 text-white flex flex-wrap gap-5 items-center justify-between">
        <div>
          <p className="text-xs uppercase tracking-widest font-semibold text-teal-200">
            PRAZZO · Administração
          </p>
          <h2 className="font-semibold text-2xl mt-2">
            Atendimento ao cliente
          </h2>
        </div>
        <div className="flex flex-wrap gap-6">
          <Felicitacoes clientes={clientes}/><Chat clientes={clientes}/>
          {tabs.slice(2).map(([nome, Icon, n]) => (
            <button
              key={nome}
              onClick={() => selecionar(nome)}
              className="text-left hover:underline"
            >
              <span className="text-2xl font-bold block">
                {(nome === "Entregas" && !catalogo.data?.fila) || !q.data
                  ? "—"
                  : n}
              </span>
              <span className="text-xs text-cyan-100">
                {nome === "Entregas"
                  ? "Pedidos pagos a entregar"
                  : "Vínculos para analisar"}
              </span>
            </button>
          ))}
        </div>
      </div>
      <nav
        aria-label="Administração"
        className="grid grid-cols-4 border bg-card p-1 rounded-xl shadow-sm"
      >
        {tabs.map(([nome, Icon, n]) => (
          <button
            key={nome}
            aria-current={aba === nome ? "page" : undefined}
            onClick={() => selecionar(nome)}
            className={`flex flex-col sm:flex-row justify-center items-center gap-1 sm:gap-2 p-2.5 rounded-lg text-xs sm:text-sm font-medium ${aba === nome ? "bg-primary text-primary-foreground" : "hover:bg-muted text-muted-foreground"}`}
          >
            <Icon size={17} />
            {nome}
          </button>
        ))}
      </nav>
      <div hidden={aba !== "Serviços"}>
        <Catalogo consulta={catalogo} />
      </div>
      <div hidden={aba === "Serviços"} className="space-y-4">
        <div className="flex flex-wrap gap-3 items-center justify-between">
          <h3 className="font-semibold text-lg">
            {aba === "Clientes"
              ? "Clientes e acessos"
              : aba === "Entregas"
                ? "Pedidos pagos para entregar"
                : "Solicitações de vínculo"}
          </h3>
          {aba === "Clientes" && (
            <>
              <label className="relative sm:ml-auto order-last sm:order-none w-full sm:w-64">
                <Search className="absolute top-2.5 left-3 size-4 text-muted-foreground" />
                <Input
                  className="pl-9 bg-card"
                  aria-label="Buscar por nome ou e-mail"
                  placeholder="Buscar por nome ou e-mail"
                  value={busca}
                  onChange={(e) => buscar(e.target.value)}
                />
              </label>
              <Button onClick={() => mostrar(!novo)} aria-expanded={novo}>
                <UserPlus size={16} className="mr-2" />
                {novo ? "Fechar" : "Pré-cadastrar"}
              </Button>
            </>
          )}
          {aba !== "Clientes" && (
            <Button
              variant="outline"
              onClick={() => {
                void q.refetch();
                void catalogo.refetch();
              }}
            >
              Atualizar
            </Button>
          )}
        </div>
        {aba === "Clientes" && novo && (
          <form
            className="rounded-xl bg-card border p-4 space-y-3"
            onSubmit={(e) => {
              e.preventDefault();
              criar.mutate();
            }}
          >
            <h3 className="font-medium">
              Pré-cadastro opcional · O cliente também pode se cadastrar sozinho
            </h3>
            <label className="block text-sm">
              Nome completo
              <Input
                required
                minLength={2}
                maxLength={120}
                value={nome}
                onChange={(e) => setNome(e.target.value)}
              />
            </label>
            <label className="block text-sm">
              E-mail do cliente
              <Input
                required
                type="email"
                maxLength={254}
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
            </label>
            <Campos dados={dados} mudar={mudar}/>
            <Button
              disabled={
                criar.isPending || nome.trim().length < 2 || !email.trim()
              }
            >
              Pré-cadastrar cliente
            </Button>
            <p className="text-xs text-muted-foreground">
              Use o pré-cadastro para preparar a área do cliente antes do
              primeiro acesso. Nenhum e-mail é enviado automaticamente. Não há
              cobrança nesta etapa.
            </p>
          </form>
        )}
        {q.isLoading && <p>Carregando usuários…</p>}
        {[q.error, criar.error, alterar.error].filter(Boolean).map((e, i) => (
          <p key={i} role="alert" className="text-destructive text-sm">
            {e!.message}
          </p>
        ))}

        {aba === "Entregas" && (!catalogo.data?.fila || catalogo.isError) && (
          <p>
            {catalogo.isLoading
              ? "Consultando pedidos…"
              : "Não foi possível consultar a fila."}
          </p>
        )}
        {q.data &&
          !lista.length &&
          (aba !== "Entregas" ||
            (catalogo.data?.fila && !catalogo.isError)) && (
            <p className="text-muted-foreground text-center py-8 rounded-xl border bg-card">
              {aba === "Clientes"
                ? "Nenhum cliente encontrado."
                : aba === "Entregas"
                  ? "Nenhuma entrega pendente."
                  : "Nenhum vínculo pendente."}
            </p>
          )}
        <div className="grid gap-3 sm:grid-cols-2">
          {lista.map((u) => (
            <article
              className="rounded-xl bg-card border shadow-sm p-4 space-y-3 [&_button]:mb-1"
              key={u.id}
            >
              <p className="font-medium">
                {u.nome} ·{" "}
                {u.papel === "admin"
                  ? "Administrador"
                  : u.ativo
                    ? "Acesso liberado"
                    : "Acesso bloqueado"}
              </p>
              <p className="text-sm break-all">{u.email}</p>
              {aba==="Clientes"&&u.papel==="usuario"&&<Perfil cliente={u.id}/>}
              <p className="text-xs text-muted-foreground">
                {u.processos} processos próprios ·{" "}
                {u.acessou ? "Conta vinculada" : "Aguardando primeiro login"}
              </p>
              {aba === "Clientes" && u.papel === "usuario" && (
                <Button
                  variant="outline"
                  size="sm"
                  className="mr-2"
                  onClick={async () => {
                    try {
                      await navigator.clipboard.writeText(
                        location.origin + "/#/",
                      );
                      setMensagem(
                        "Link copiado. O cliente deve entrar com o e-mail cadastrado; o login identifica a área dele.",
                      );
                    } catch {
                      setMensagem(
                        "Copie o endereço deste aplicativo e envie ao cliente.",
                      );
                    }
                  }}
                >
                  Copiar link de acesso
                </Button>
              )}
              {u.papel === "usuario" && (
                <Button className="mr-2" size="sm" onClick={() => setPortal(u)}>
                  {aba === "Entregas"
                    ? "Ver entregas (" +
                      fila.find((f) => f.cliente_id === u.id)?.total +
                      ")"
                    : aba === "Vínculos"
                      ? "Analisar vínculos (" + u.solicitacoes + ")"
                      : "Abrir cliente"}
                </Button>
              )}
              {aba === "Clientes" && u.papel === "usuario" && (
                <Button
                  size="sm"
                  variant="outline"
                  disabled={alterar.isPending}
                  onClick={() => {
                    if (
                      u.ativo &&
                      !window.confirm(
                        `Bloquear o acesso de ${u.nome}? Os dados serão preservados.`,
                      )
                    )
                      return;
                    alterar.mutate(u);
                  }}
                >
                  {u.ativo ? "Bloquear acesso" : "Liberar acesso"}
                </Button>
              )}
            </article>
          ))}
        </div>
        {aba === "Clientes" && (
          <p className="text-sm text-muted-foreground">
            O bloqueio impede as próximas requisições, inclusive em sessões já
            abertas. Ele não exclui os dados. O login pelo Google não reativa
            contas bloqueadas.
          </p>
        )}
        {mensagem && (
          <p role="status" className="text-sm">
            {mensagem}
          </p>
        )}
      </div>
      {portal && (
        <Dialog
          open
          onOpenChange={(v) => {
            if (!v) setPortal(null);
          }}
        >
          <DialogContent className="max-w-4xl w-[96vw] p-4 sm:p-6 max-h-[90vh] overflow-y-auto">
            <DialogHeader>
              <DialogTitle>Portal de {portal.nome}</DialogTitle>
            </DialogHeader>
            <GestaoPortal
              inicial={aba === "Vínculos" ? "Processos" : "Pedidos"}
              key={portal.id}
              id={portal.id}
            />
          </DialogContent>
        </Dialog>
      )}
    </section>
  );
}
