import { Bell, ArrowRight, Check, ChevronDown, CalendarDays, FileText, MessagesSquare, FolderOpen } from "lucide-react";
import { Empresa } from "@/components/Empresa";
import { Logo } from "@/components/Logo";
import "./apresentacao.css";

const recursos = [
  [FolderOpen,"Carteira de processos","Importe uma planilha ou cadastre pelo número CNJ. Use apelidos para encontrar cada caso com facilidade."],
  [FileText,"Publicações do DJEN","Leia o texto das publicações dos processos ativos e marque o que já foi lido ou informado ao cliente."],
  [CalendarDays,"Cálculo de prazos","Escolha dias úteis ou corridos, confira as suspensões cadastradas e ajuste o vencimento quando necessário."],
  [MessagesSquare,"Curadoria pelo chat","Escolha dois processos para receber uma curadoria gratuita em cada um. Troque arquivos e mensagens com a equipe."],
] as const;

const perguntas = [
  ["Como começo a usar o PRAZZO?","Crie sua conta com Google ou com e-mail e senha. Ative a assinatura com seu cartão e cadastre seus processos, individualmente ou em lote."],
  ["Quando começa a cobrança?","A primeira assinatura tem 30 dias gratuitos. Depois desse período, o cartão cadastrado será cobrado mensalmente em R$ 49,99. Você pode cancelar a assinatura pelo painel."],
  ["Quais processos entram no limite de 500?","O limite é por advogado e inclui os processos pausados. Você pode organizar a carteira e decidir quais processos manter em acompanhamento."],
  ["Posso receber avisos no celular?","Em Assinatura, ative os avisos de novas publicações e os lembretes de prazos salvos. Escolha um aparelho compatível ou o e-mail quando disponível. Os avisos são auxiliares e podem sofrer atrasos."],
  ["Como são feitas as consultas?","O PRAZZO busca diariamente as publicações dos processos ativos no Diário de Justiça Eletrônico Nacional (DJEN). Confira as intimações nos canais oficiais e valide os prazos de cada caso."],
  ["A curadoria faz parte do plano?","Sua assinatura inclui uma curadoria gratuita por processo em dois processos diferentes, uma única vez por conta. O benefício não se renova mensalmente. Outras curadorias são combinadas no chat. Você também pode solicitar serviços como petições, GRERJ e cálculos trabalhistas. Combine o preço e a entrega no chat antes de contratar."],
] as const;

function Criar(){return <a className="pz-cta" href="#/cadastro">Criar minha conta <ArrowRight size={18}/></a>}

export default function Apresentacao(){
  function ir(id:string){document.getElementById(id)?.scrollIntoView({behavior:matchMedia("(prefers-reduced-motion: reduce)").matches?"instant":"smooth"});}
  return <>
    <div className="pz">
      <header className="pz-wrap pz-top">
        <Logo className="pz-logo" />
        <nav aria-label="Conheça o PRAZZO">
          <button onClick={()=>ir("recursos")}>Recursos</button>
          <button onClick={()=>ir("plano")}>Plano</button>
          <button onClick={()=>ir("duvidas")}>Dúvidas</button>
        </nav>
        <a className="pz-login" href="#/entrar">Entrar <ArrowRight size={16}/></a>
      </header>
      <main>
        <section className="pz-wrap pz-intro">
          <div>
            <p className="pz-label">Gestão processual para advogados</p>
            <h1>Seus processos,<br/>publicações e prazos<br/><em>em um só lugar.</em></h1>
            <p className="pz-lead">Acompanhe até 500 processos, receba as publicações do DJEN e organize seus prazos por R$ 49,99 ao mês.</p>
            <p className="mt-5 max-w-md flex items-start gap-3 rounded-xl border border-teal-700/20 bg-teal-50 px-4 py-3 text-sm text-teal-950"><MessagesSquare size={21} className="mt-0.5"/><span><strong className="block text-base">2 curadorias grátis com a assinatura</strong>Uma solicitação em cada um de dois processos diferentes. Benefício único por conta.</span></p>
            <div className="pz-actions"><Criar/><button onClick={()=>ir("recursos")}>Conhecer o PRAZZO <ChevronDown size={16}/></button></div>
            <p className="pz-fine"><Check size={16}/> 30 dias grátis na primeira assinatura com cartão</p>
          </div>
          <img src="/pasta-prazzo.svg" width="600" height="540" alt="" />
        </section>
        <section id="recursos" className="pz-band">
          <div className="pz-wrap">
            <p className="pz-label">Recursos</p>
            <h2>Da publicação ao próximo passo.</h2>
            <aside className="pz-alertas" aria-labelledby="titulo-avisos">
              <Bell size={28} strokeWidth={1.7} aria-hidden="true"/>
              <div>
                <h3 id="titulo-avisos">Notificações inteligentes</h3>
                <p>Receba avisos de novas publicações e lembretes de prazos no celular ou por e-mail, conforme a disponibilidade do canal. Escolha o que receber na aba Assinatura.</p>
                <strong>Incluídas na assinatura de R$ 49,99 por mês.</strong>
              </div>
            </aside>
            <div className="pz-features">{recursos.map(([Icon,titulo,descricao])=><article key={titulo}>
              <Icon size={29} strokeWidth={1.65}/><h3>{titulo}</h3><p>{descricao}</p>
            </article>)}</div>
          </div>
        </section>
        <section id="plano" className="pz-wrap pz-bottom">
          <div className="pz-price">
            <p className="pz-label">Plano mensal</p>
            <h2>R$ 49,99 <small>/ mês</small></h2>
            <p>30 dias grátis na primeira assinatura. Cadastre seu cartão para ativar.</p>
            <ul>{["Até 500 processos por advogado","Uma curadoria grátis em cada um de dois processos por conta","Consulta diária ao DJEN","Calendário e cálculo de prazos","Notificações de publicações e prazos","Cancelamento pelo painel"].map(l=><li key={l}><Check size={18}/>{l}</li>)}</ul>
            <Criar/>
            <p>Curadorias adicionais e outros serviços são cobrados à parte.</p>
          </div>
          <div id="duvidas">
            <p className="pz-label">Dúvidas frequentes</p><h2>Antes de começar</h2>
            <details><summary>Quais dados do Google o PRAZZO utiliza?<ChevronDown size={19}/></summary><p>Se escolher o login com Google, usamos seu identificador, nome e e-mail para autenticar o acesso e identificar sua conta. Esse login não exige acesso ao Gmail ou ao Drive.</p></details>
            {perguntas.map(([q,a])=><details key={q}><summary>{q}<ChevronDown size={19}/></summary><p>{a}</p></details>)}
          </div>
        </section>
      </main>
    </div>
    <Empresa/>
  </>;
}
