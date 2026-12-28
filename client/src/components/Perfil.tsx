import { formatarWhatsApp, whatsappPerfil } from "@shared/contatos";
import { useState } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { apiRequest, queryClient } from "@/lib/queryClient";
import {
  Dialog,
  DialogContent,
  DialogTitle,
  DialogDescription,
  DialogTrigger,
} from "./ui/dialog";
import { Input } from "./ui/input";
import { Button } from "./ui/button";
import { Cake, ContactRound, Send } from "lucide-react";

type Dados = { whatsapp: string; cpf: string; oab: string; nascimento: string };
export const vazio: Dados = { whatsapp: "", cpf: "", oab: "", nascimento: "" };
function formatar(cpf: string) {
  return cpf
    .replace(/^(\d{3})(\d)/, "$1.$2")
    .replace(/^(\d{3}\.\d{3})(\d)/, "$1.$2")
    .replace(/^(\d{3}\.\d{3}\.\d{3})(\d)/, "$1-$2");
}
export function Campos({
  dados,
  mudar,
}: {
  dados: Dados;
  mudar: (v: Dados) => void;
}) {
  return (
    <div className="grid gap-3 text-sm sm:grid-cols-2">
      <label className="sm:col-span-2">
        Data de nascimento
        <Input
          type="text" inputMode="numeric" autoComplete="bday"
          placeholder="DD/MM/AAAA" maxLength={10} className="text-base"
          pattern="[0-9]{2}/[0-9]{2}/[0-9]{4}" title="Digite a data no formato DD/MM/AAAA"
          value={dados.nascimento.replace(/^(\d{4})-(\d{2})-(\d{2})$/, "$3/$2/$1")}
          onChange={(e) => {
            const raw = e.target.value;
            const digitos = raw.replace(/\D/g, "").slice(0, 8);
            const data = digitos.length === 8
              ? digitos.slice(4) + "-" + digitos.slice(2, 4) + "-" + digitos.slice(0, 2)
              : digitos.replace(/^(\d{2})(\d)/, "$1/$2").replace(/^(\d{2}\/\d{2})(\d)/, "$1/$2");
            mudar({ ...dados, nascimento: /^\d{4}-\d{2}-\d{2}$/.test(raw) ? raw : data });
          }}
        />
      </label>
      <label>
        OAB · UF e número
        <Input
          placeholder="RJ 123456"
          maxLength={32}
          value={dados.oab}
          onChange={(e) =>
            mudar({ ...dados, oab: e.target.value.toUpperCase() })
          }
        />
      </label>
      <label>
        CPF
        <Input
          inputMode="numeric"
          autoComplete="off"
          placeholder="000.000.000-00"
          value={formatar(dados.cpf)}
          onChange={(e) =>
            mudar({
              ...dados,
              cpf: e.target.value.replace(/\D/g, "").slice(0, 11),
            })
          }
        />
      </label>
      <label className="sm:col-span-2">
        WhatsApp com DDD
        <Input type="tel" autoComplete="tel" maxLength={50}
          placeholder="(21) 99999-9999" value={dados.whatsapp}
          onChange={e => mudar({ ...dados, whatsapp: e.target.value })}
          onBlur={e => {
            const n = whatsappPerfil(e.target.value);
            if (n) mudar({ ...dados, whatsapp: formatarWhatsApp(n) });
          }}
        />
      </label>
      <p className="text-xs text-muted-foreground sm:col-span-2">
        CPF, OAB, nascimento e WhatsApp são opcionais. A administração pode consultar
        esses dados e usar o aniversário para enviar felicitações pelo chat.
      </p>
    </div>
  );
}
type PerfilDados = Dados & { nome: string; revisao: number };
function Editar({
  inicial,
  url,
  salvo,
}: {
  inicial: PerfilDados;
  url: string;
  salvo: (nome: string) => void;
}) {
  const [nome, nomear] = useState(inicial.nome);
  const [dados, mudar] = useState<Dados>({
    whatsapp: formatarWhatsApp(inicial.whatsapp),
    cpf: inicial.cpf,
    oab: inicial.oab,
    nascimento: inicial.nascimento,
  });
  const m = useMutation({
    mutationFn: async () => {
      await apiRequest("POST", url, {
        ...dados,
        nome,
        revisao: inicial.revisao,
      });
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["/api/admin/usuarios"] });
      salvo(nome.trim());
    },
    gcTime: 0,
  });
  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        m.mutate();
      }}
    >
      <label className="block text-sm">
        Nome completo
        <Input
          required
          minLength={2}
          maxLength={120}
          value={nome}
          onChange={(e) => nomear(e.target.value)}
        />
      </label>
      <Campos dados={dados} mudar={mudar} />
      {m.error && (
        <p role="alert" className="text-sm text-destructive">
          {m.error.message}
        </p>
      )}
      <Button
        className="w-full"
        disabled={m.isPending || nome.trim().length < 2}
      >
        {m.isPending ? "Salvando…" : "Salvar cadastro"}
      </Button>
    </form>
  );
}
export function Perfil({
  cliente,
  aoSalvar,
}: {
  cliente?: string;
  aoSalvar?: (n: string) => void;
}) {
  const [aberto, abrir] = useState(false),
    [salvo, confirmar] = useState(false);
  const url = "/api/portal/perfil" + (cliente ? "?cliente=" + cliente : "");
  const q = useQuery<PerfilDados>({
    queryKey: [url],
    enabled: aberto,
    queryFn: async () => (await apiRequest("GET", url)).json(),
    gcTime: 0,
    staleTime: 0,
  });
  return (
    <Dialog
      open={aberto}
      onOpenChange={(v) => {
        abrir(v);
        confirmar(false);
        if (!v) queryClient.removeQueries({ queryKey: [url] });
      }}
    >
      <DialogTrigger asChild>
        <Button size="sm" variant="outline" className="mr-2">
          <ContactRound size={16} className="mr-2" />
          {cliente ? "Cadastro" : "Meu cadastro"}
        </Button>
      </DialogTrigger>
      {salvo && (
        <span role="status" className="text-sm text-primary">
          Cadastro salvo.
        </span>
      )}
      <DialogContent className="max-h-[92dvh] overflow-auto w-[94vw] rounded-xl">
        <DialogTitle>
          {cliente ? "Cadastro do cliente" : "Meu cadastro"}
        </DialogTitle>
        <DialogDescription>
          Confira seus dados de identificação.
        </DialogDescription>
        {!cliente && <a className="underline underline-offset-4" href="/excluir-conta.html">Excluir minha conta</a>}
        {q.isError ? (
          <p role="alert">Não foi possível abrir o cadastro.</p>
        ) : q.isFetching || !q.data ? (
          <p>Carregando…</p>
        ) : (
          <Editar
            inicial={q.data}
            url={url}
            salvo={(n) => {
              confirmar(true);
              abrir(false);
              aoSalvar?.(n);
              queryClient.removeQueries({ queryKey: [url] });
            }}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}
type Pessoa = {
  id: string;
  nome: string;
  email: string;
  aniversario?: string;
  ativo: boolean;
  acessou: boolean;
};
const modelos: Record<string, string> = {
  Aniversário:
    "Feliz aniversário, {nome}! Que este novo ano de vida traga saúde, alegrias e boas conquistas. Um abraço, Cesar.",
  "Dia da Advocacia":
    "{nome}, neste 11 de agosto, desejo a você um feliz Dia da Advocacia! Que seu trabalho continue fazendo a diferença na vida de tantas pessoas. Um abraço, Cesar.",
  Natal:
    "Feliz Natal, {nome}! Que você e sua família tenham dias de paz e alegria. Um abraço, Cesar.",
  "Ano-Novo":
    "Feliz Ano-Novo, {nome}! Desejo muita saúde, novos projetos e boas realizações. Um abraço, Cesar.",
  "Outra data": "Olá, {nome}! ",
};
function Mensagem({ pessoa }: { pessoa: Pessoa }) {
  const modelo = (tipo: string) =>
    modelos[tipo].replace("{nome}", () => pessoa.nome.split(" ")[0]);
  const [tipo, escolher] = useState("Aniversário"),
    [texto, editar] = useState(modelo(tipo)),
    [envio, gerar] = useState(() => crypto.randomUUID());
  const m = useMutation({
    mutationFn: async () => {
      await apiRequest("POST", "/api/portal/chat?cliente=" + pessoa.id, {
        envio,
        texto,
      });
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({
        queryKey: ["chat", "/api/portal/chat?cliente=" + pessoa.id],
      });
    },
  });
  return (
    <div className="space-y-3 text-sm border-t pt-3">
      <p>
        Para <strong>{pessoa.nome}</strong> · {pessoa.email}
      </p>
      <label className="block">
        Ocasião
        <select
          className="w-full bg-background rounded-md border p-2"
          disabled={m.isPending}
          value={tipo}
          onChange={(e) => {
            escolher(e.target.value);
            editar(modelo(e.target.value));
            gerar(crypto.randomUUID());
            m.reset();
          }}
        >
          {Object.keys(modelos).map((x) => (
            <option key={x}>{x}</option>
          ))}
        </select>
      </label>
      <label className="block">
        Mensagem
        <textarea
          className="block bg-background rounded-md w-full border p-3"
          rows={5}
          maxLength={5000}
          disabled={m.isPending}
          value={texto}
          onChange={(e) => {
            editar(e.target.value);
            gerar(crypto.randomUUID());
            m.reset();
          }}
        />
      </label>
      {m.isSuccess ? (
        <p role="status" className="font-medium text-primary">
          Mensagem enviada no chat de {pessoa.nome}.
        </p>
      ) : (
        <Button
          disabled={m.isPending || !texto.trim()}
          onClick={() => m.mutate()}
        >
          <Send size={16} className="mr-2" />
          Enviar pelo chat
        </Button>
      )}
      {m.isError && (
        <p role="alert">
          Não foi possível confirmar. Confira a conversa antes de reenviar.
        </p>
      )}
    </div>
  );
}
export function Felicitacoes({ clientes }: { clientes: Pessoa[] }) {
  const hoje = new Intl.DateTimeFormat("pt-BR", {
    day: "2-digit",
    month: "2-digit",
    timeZone: "America/Sao_Paulo",
  }).format(new Date());
  const aptos = clientes.filter((c) => c.ativo && c.acessou);
  const mes = aptos
    .filter((c) => c.aniversario?.slice(3) === hoje.slice(3))
    .sort((a, b) => a.aniversario!.localeCompare(b.aniversario!));
  const dia = mes.filter((c) => c.aniversario === hoje);
  const [id, selecionar] = useState("");
  const pessoa = aptos.find((c) => c.id === id);
  return (
    <Dialog onOpenChange={() => selecionar("")}>
      <DialogTrigger asChild>
        <Button variant="secondary">
          <Cake className="mr-2" size={17} />
          Felicitações{dia.length ? " · " + dia.length + " hoje" : ""}
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[92dvh] overflow-auto w-[94vw] rounded-xl [overflow-wrap:anywhere]">
        <DialogTitle>Felicitações</DialogTitle>
        <DialogDescription>
          Escolha um cliente com acesso ativo. A mensagem será enviada apenas na
          conversa privada dele.
        </DialogDescription>
        <div className="space-y-2 text-sm">
          <h3 className="font-semibold">
            Aniversariantes do mês · {mes.length}
          </h3>
          <div className="max-h-32 overflow-auto">
            {[...dia, ...mes.filter((c) => c.aniversario !== hoje)].map((c) => (
              <button
                key={c.id}
                className="w-full rounded-md text-left hover:bg-muted p-2"
                onClick={() => selecionar(c.id)}
              >
                <strong className="text-primary">
                  {c.aniversario === hoje ? "Hoje" : c.aniversario}
                </strong>{" "}
                · {c.nome}
              </button>
            ))}
          </div>
        </div>
        <label className="text-sm">
          Cliente
          <select
            className="w-full min-w-0 bg-background rounded-md border p-2"
            value={id}
            onChange={(e) => selecionar(e.target.value)}
          >
            <option value="">Escolha o destinatário</option>
            {aptos.map((c) => (
              <option key={c.id} value={c.id}>
                {c.nome} · {c.email}
              </option>
            ))}
          </select>
        </label>
        {pessoa && <Mensagem key={id} pessoa={pessoa} />}
      </DialogContent>
    </Dialog>
  );
}
