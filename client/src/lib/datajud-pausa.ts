const KEY='painel-datajud:retomar-apos';
export function registrarPausaDatajud(segundos:number){
 const ate=Date.now()+Math.max(60,Number.isFinite(segundos)?segundos:60)*1000;
 localStorage.setItem(KEY,String(Math.max(ate,Number(localStorage.getItem(KEY))||0)));
}
export function verificarPausaDatajud(){
 const ate=Number(localStorage.getItem(KEY))||0;
 if(ate>Date.now())throw Error(`A fonte DataJud pediu uma pausa. Aguarde mais ${Math.ceil((ate-Date.now())/1000)} segundos antes de retomar.`);
}
