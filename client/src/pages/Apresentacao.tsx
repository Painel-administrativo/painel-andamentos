import { ArrowRight, Check, ChevronDown, CalendarDays, FileText, MessagesSquare, FolderOpen } from "lucide-react";
import { Empresa } from "@/components/Empresa";
import { Logo } from "@/components/Logo";
import "./apresentacao.css";

const recursos = [
  [FolderOpen,"Carteira de processos","Importe uma planilha ou cadastre pelo número CNJ. Use apelidos para encontrar cada caso com facilidade."],
  [FileText,"Publicações do DJEN","Leia o texto das publicações dos processos ativos e marque o que já foi lido ou informado ao cliente."],
  [CalendarDays,"Cálculo de prazos","Escolha dias úteis ou corridos, confira as suspensões cadastradas e ajuste o vencimento quando necessário."],
  [MessagesSquare,"Curadoria pelo chat","Peça ajuda com um processo, combine o valor do serviço e troque arquivos e mensagens com a equipe."],
] as const;

const perguntas = [
  ["Como começo a usar o PRAZZO?","Crie sua conta com Google ou com e-mail e senha. Ative a assinatura com seu cartão e cadastre seus processos, individualmente ou em lote."],
  ["Quando começa a cobrança?","A primeira assinatura tem 30 dias gratuitos. Depois desse período, o cartão cadastrado será cobrado mensalmente em R$ 49,99. Você pode cancelar a assinatura pelo painel."],
  ["Quais processos entram no limite de 500?","O limite é por advogado e inclui os processos pausados. Você pode organizar a carteira e decidir quais processos manter em acompanhamento."],
  ["Como são feitas as consultas?","O PRAZZO busca diariamente as publicações dos processos ativos no Diário de Justiça Eletrônico Nacional (DJEN). Os andamentos dependem da cobertura e da disponibilidade do DataJud. Confira as intimações nos canais oficiais e valide os prazos de cada caso."],
  ["A curadoria faz parte do plano?","A curadoria por processo é opcional e cobrada à parte. Você também pode solicitar serviços como petições, GRERJ e cálculos trabalhistas. Combine o preço e a entrega no chat antes de contratar."],
] as const;

function Criar(){return <a className="pz-cta" href="#/cadastro">Criar minha conta <ArrowRight size={18}/></a>}

export default function Apresentacao(){
  function ir(id:string){document.getElementById(id)?.scrollIntoView({behavior:matchMedia("(prefers-reduced-motion: reduce)").matches?"instant":"smooth"});}
  return <>
    <div className="pz">
      <header className="pz-wrap pz-top">
        <div className="pz-logo"><span><Logo/></span>PRAZZO</div>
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
            <div className="pz-actions"><Criar/><button onClick={()=>ir("recursos")}>Conhecer o PRAZZO <ChevronDown size={16}/></button></div>
            <p className="pz-fine"><Check size={16}/> 30 dias grátis na primeira assinatura com cartão</p>
          </div>
          <img src="/pasta-prazzo.svg" width="600" height="540" alt="" />
        </section>
        <section id="recursos" className="pz-band">
          <div className="pz-wrap">
            <p className="pz-label">Recursos</p>
            <h2>Da publicação ao próximo passo.</h2>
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
            <ul>{["Até 500 processos por advogado","Consulta diária ao DJEN","Calendário e cálculo de prazos","Cancelamento pelo painel"].map(l=><li key={l}><Check size={18}/>{l}</li>)}</ul>
            <Criar/>
            <p>Curadoria e serviços avulsos são cobrados à parte, com preço a combinar no chat.</p>
          </div>
          <div id="duvidas">
            <p className="pz-label">Dúvidas frequentes</p><h2>Antes de começar</h2>
            {perguntas.map(([q,a])=><details key={q}><summary>{q}<ChevronDown size={19}/></summary><p>{a}</p></details>)}
          </div>
        </section>
      </main>
    </div>
    <Empresa/>
  </>;
}
