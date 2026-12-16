import { useMemo, useState } from "react";
import { Activity, ChevronDown, RefreshCw } from "lucide-react";
import type { ProcessoComSnapshot } from "@shared/schema";
import { categorias, diagnostico, verificarAndamentos, type Categoria } from "@shared/verificacao-andamentos";
import { formatarCNJ } from "@/lib/cnj";
import { Button } from "@/components/ui/button";

const data = (em:string) => new Date(em).toLocaleString("pt-BR", {
  timeZone:"America/Sao_Paulo", dateStyle:"short", timeStyle:"short"
});
const filtros = Object.keys(categorias) as Categoria[];

export function VerificacaoAndamentos({processos, bloqueado, pendente, consultar, recarregar}:{
  processos:ProcessoComSnapshot[];
  bloqueado:boolean;
  pendente:boolean;
  consultar:(ids:number[],modo:"falhas"|"pendentes"|"2ograu"|"selecao")=>void;
  recarregar:()=>void;
}){
  const {itens,totais}=useMemo(()=>verificarAndamentos(processos),[processos]);
  const [aberto,abrir]=useState(false);
  const [filtro,filtrar]=useState<Categoria|null>(null);
  const [busca,buscar]=useState("");
  const [limite,mostrar]=useState(15);
  const selecionado=filtro??filtros.find(f=>totais[f]>0)??"ok";
  const termo=busca.trim().toLowerCase();
  const lista=itens.filter(({p,categoria})=>categoria===selecionado &&
    (!termo || [p.apelido,p.tribunal,p.numero,formatarCNJ(p.numero)].some(v=>v?.toLowerCase().includes(termo))))
    .sort((a,b)=>(b.p.snapshot?.consultadoEm??"").localeCompare(a.p.snapshot?.consultadoEm??""));
  const recuperados=itens.filter(i=>i.recuperado).length;
  const erros=itens.filter(i=>i.categoria==="erro");
  const negados=erros.filter(i=>/401|403/.test(i.p.snapshot?.erro??"")).length;
  const modo=selecionado==="erro"?"falhas":selecionado==="2o_grau"?"2ograu":selecionado==="ok"?"selecao":"pendentes";
  const repetir=selecionado!=="ok";
  return <section className="mb-4 rounded-xl border bg-card shadow-sm" aria-label="Verificação de andamentos">
    <button className="flex w-full items-center gap-3 p-4 text-left" aria-expanded={aberto}
      onClick={()=>abrir(!aberto)}>
      <Activity className={totais.erro?"text-amber-600":"text-primary"} size={20}/>
      <span className="flex-1">
        <span className="block font-semibold text-sm">Verificação de andamentos</span>
        <span className="text-xs text-muted-foreground">DataJud · {totais.ok} de {itens.length} com sucesso · {totais.pendente} sem consulta · {totais.nao_encontrado} não encontrados · {totais["2o_grau"]} manuais</span>
      </span>
      <span className={totais.erro?"font-medium text-sm text-amber-700 dark:text-amber-300":"text-sm text-muted-foreground"}>
        {totais.erro} {totais.erro===1?"erro":"erros"}
      </span>
      <ChevronDown size={16} className={aberto?"rotate-180":""}/>
    </button>
    {aberto && <div className="border-t p-4 space-y-4">
      <div className="flex flex-wrap gap-2">
        {filtros.map(f=><Button key={f} size="sm" aria-pressed={selecionado===f}
          variant={selecionado===f?"default":"outline"}
          onClick={()=>{filtrar(f);mostrar(15);}}>{categorias[f]} ({totais[f]})</Button>)}
      </div>
      <div className="text-xs text-muted-foreground space-y-1">
        <p>Último resultado gravado por processo · horário de Brasília. {recuperados} com sucesso após erro na consulta anterior.</p>
        {!!negados && <p className="text-amber-700 dark:text-amber-300">{negados} com acesso recusado. Teste um processo antes de repetir o lote. Se a recusa persistir, confira o acesso ao DataJud.</p>}
        {pendente && <p>Retome ou encerre a atualização anterior antes de iniciar outra.</p>}
      </div>
      <div className="flex flex-wrap gap-2">
        <input type="search" aria-label="Pesquisar nas consultas" placeholder="Número, apelido ou tribunal"
          className="min-w-0 flex-auto rounded-md border bg-background px-3 py-2 text-sm"
          value={busca} onChange={e=>{buscar(e.target.value);mostrar(15);}}/>
        <Button variant="outline" disabled={bloqueado} onClick={recarregar}>Atualizar lista</Button>
        {repetir && <Button disabled={bloqueado||pendente||!lista.length}
          onClick={()=>consultar(lista.map(i=>Number(i.p.id)),modo)}>
          <RefreshCw size={15}/>{selecionado==="erro"?"Reconsultar erros":"Consultar seleção"} ({lista.length})
        </Button>}
      </div>
      <div className="divide-y">
        {lista.slice(0,limite).map(({p,historico,categoria,recuperado})=>{
          const s=p.snapshot;
          return <div className="py-3 flex flex-wrap gap-3 items-start" key={p.id}>
            <div className="flex-1 min-w-[200px] text-sm break-words">
              <p className="font-medium">{formatarCNJ(p.numero)} · {p.tribunal}</p>
              {p.apelido && <p className="text-muted-foreground">{p.apelido}</p>}
              <p className="text-xs mt-1">{categoria==="erro"?diagnostico(s?.erro):recuperado?"Recuperado após erro":categorias[categoria]}{s && " · "+data(s.consultadoEm)}</p>
              {categoria!=="ok" && p.dados && <p className="text-xs text-amber-700 dark:text-amber-300">Dados anteriores preservados{s?.ultimoSucessoEm?" · última consulta com sucesso em "+data(s.ultimoSucessoEm):" · data do sucesso desconhecida"}</p>}
              {!!historico.length && <details className="mt-2 text-xs">
                <summary className="cursor-pointer text-primary">Histórico de consultas ({historico.length})</summary>
                <ol className="mt-2 space-y-1">{historico.map((h,i)=><li key={i}>{data(h.em)} · {categorias[h.status as Categoria]??h.status} {h.erro}</li>)}</ol>
              </details>}
            </div>
            <Button size="sm" variant="outline" disabled={bloqueado||pendente}
              onClick={()=>consultar([Number(p.id)],modo)}>Consultar este</Button>
          </div>;
        })}
        {!lista.length && <p className="text-sm text-muted-foreground py-4">Nenhum processo neste filtro.</p>}
      </div>
      {limite<lista.length && <Button variant="outline" onClick={()=>mostrar(limite+15)}>Mostrar mais ({lista.length-limite})</Button>}
    </div>}
  </section>;
}
