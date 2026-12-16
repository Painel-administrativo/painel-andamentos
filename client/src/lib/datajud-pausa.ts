const KEY='painel-datajud:retomar-apos';
export function registrarPausaDatajud(segundos:number){
 const ate=Date.now()+Math.max(60,Number.isFinite(segundos)?segundos:60)*1000;
 localStorage.setItem(KEY,String(Math.max(ate,Number(localStorage.getItem(KEY))||0)));
}
export function verificarPausaDatajud(){
 const ate=Number(localStorage.getItem(KEY))||0;
 if(ate>Date.now())throw Error(`A fonte DataJud pediu uma pausa. Aguarde mais ${Math.ceil((ate-Date.now())/1000)} segundos antes de retomar.`);
}

export function segundosRestantes(){
 return Math.max(0,Math.ceil(((Number(localStorage.getItem(KEY))||0)-Date.now())/1000));
}

// Uma rodada tem no máximo duas retomadas. Nunca repetir recusas de acesso.
export function intervaloRetomada(tentativa:number,segundos:number,mensagem:string) {
 if(tentativa<1 || tentativa>2 || !Number.isFinite(segundos) || segundos<=0 ||
    /401|403|recusada/i.test(mensagem)) return null;
 return Math.max(Math.ceil(segundos),tentativa===1?60:120);
}

export async function aguardarDatajud(segundos:number,parar:()=>boolean,avisar:(restam:number)=>void){
 const fim=Date.now()+segundos*1000;
 try{
  while(!parar()){
   const restam=Math.max(Math.ceil((fim-Date.now())/1000),segundosRestantes());
   if(restam<=0)return true;
   avisar(restam);
   await new Promise(resolve=>setTimeout(resolve,1000));
  }
  return false;
 }finally{avisar(0);}
}
