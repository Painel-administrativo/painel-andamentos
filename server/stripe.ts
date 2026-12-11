import Stripe from 'stripe';
import type {Express, Request, Response} from 'express';
import type {Pool} from 'pg';
import {currentActor} from './tenant-context';

export function config(){
 const {STRIPE_SECRET_KEY:key,STRIPE_WEBHOOK_SECRET:secret,STRIPE_ORIGIN:origin}=process.env;
 if(!key?.startsWith('sk_test_')||!secret?.startsWith('whsec_')||!origin?.startsWith('https://'))return;
 try{if(new URL(origin).origin===origin)return {stripe:new Stripe(key,{timeout:8000,maxNetworkRetries:1}),secret,origin};}catch{}
}
export function params(id:string,email:string,origin:string):Stripe.Checkout.SessionCreateParams{
 return {mode:'subscription',customer_email:email,payment_method_types:['card'],payment_method_collection:'always',
 success_url:origin+'/?stripe=sucesso',cancel_url:origin+'/?stripe=voltar',
 metadata:{adesao:id},subscription_data:{trial_period_days:30,metadata:{adesao:id}},
 line_items:[{quantity:1,price_data:{currency:'brl',unit_amount:300,recurring:{interval:'day',interval_count:30},
 product_data:{name:'PRAZZO • Acompanhamento de um processo'}}}]};
}
async function sync(db:Pool,s:Stripe.Subscription){
 if(s.livemode||!s.metadata.adesao)return;
 const ended=['canceled','incomplete_expired'].includes(s.status);
 await db.query(`UPDATE public.painel_stripe SET assinatura=$2,estado=$3,proxima=to_timestamp($4),encerrada=$5
 WHERE id::text=$1 AND NOT encerrada AND (assinatura IS NULL OR assinatura=$2)`,
 [s.metadata.adesao,s.id,s.status,ended?null:s.items.data[0].current_period_end,ended]);
}
export function webhookStripe(app:Express,db:Pool){
 app.post('/api/stripe/webhook',async(req,res)=>{
  const c=config();if(!c)return res.sendStatus(503);
  let event:Stripe.Event;
  try{event=c.stripe.webhooks.constructEvent((req as any).rawBody,req.get('stripe-signature')||'',c.secret);}
  catch{return res.sendStatus(400);}
  if(event.livemode)return res.sendStatus(400);
  try{
   if(event.type==='checkout.session.expired'){
    const s=event.data.object;
    await db.query("UPDATE public.painel_stripe SET estado='expirada',encerrada=true WHERE id::text=$1 AND sessao=$2 AND assinatura IS NULL",[s.metadata?.adesao,s.id]);
   }else if(['customer.subscription.created','customer.subscription.updated','customer.subscription.deleted'].includes(event.type)){
    const obj=event.data.object as Stripe.Subscription;
    if(obj.metadata?.adesao)await sync(db,await c.stripe.subscriptions.retrieve(obj.id));
   }
   res.sendStatus(200);
  }catch{res.sendStatus(503);}
 });
}
export function registrarStripe(app:Express,db:Pool){
 async function handle(req:Request,res:Response){
  const a=currentActor(),c=config();
  if(!a||a.system)return res.sendStatus(403);
  if(!c)return res.json({ativo:false});
  const admin=a.role==='admin';
  try{
   const u=(await db.query(`SELECT id,email FROM public.painel_usuarios WHERE papel='usuario' AND ${admin?'id=$1':'user_id=$1 AND ativo'}`,[admin?req.query.cliente:a.uid])).rows[0];
   if(!u)return res.sendStatus(403);
   if(req.method==='GET'){
    const rows=(await db.query('SELECT id,processo_id,estado,proxima FROM public.painel_stripe WHERE cliente_id=$1 AND NOT encerrada',[u.id])).rows;
    return res.json({ativo:true,rows});
   }
   if(req.get('origin')!==c.origin)return res.sendStatus(403);
   const {acao,processo,id}=req.body;
   if(acao==='assinar'&&!admin&&Number.isSafeInteger(processo)){
    const row=(await db.query(`INSERT INTO public.painel_stripe(cliente_id,processo_id)
      SELECT cliente_id,processo_id FROM public.painel_portal_processos WHERE cliente_id=$1 AND processo_id=$2 FOR UPDATE
      ON CONFLICT(cliente_id,processo_id) WHERE NOT encerrada DO UPDATE SET cliente_id=excluded.cliente_id RETURNING *`,[u.id,processo])).rows[0];
    if(!row||row.assinatura)return res.sendStatus(409);
    const session=row.sessao?await c.stripe.checkout.sessions.retrieve(row.sessao):
      await c.stripe.checkout.sessions.create(params(row.id,u.email,c.origin),{idempotencyKey:row.id});
    await db.query('UPDATE public.painel_stripe SET sessao=$2 WHERE id=$1',[row.id,session.id]);
    if(session.status==='expired')await db.query("UPDATE public.painel_stripe SET encerrada=true,estado='expirada' WHERE id=$1 AND assinatura IS NULL",[row.id]);
    if(!session.url)return res.status(409).json({error:'Atualize o painel para conferir a adesão.'});
    return res.json({url:session.url});
   }
   const row=(await db.query('SELECT * FROM public.painel_stripe WHERE cliente_id=$1 AND id=$2 AND NOT encerrada',[u.id,id])).rows[0];
   if(!row)return res.sendStatus(404);
   if(acao==='cancelar'){
    if(row.assinatura)await sync(db,await c.stripe.subscriptions.cancel(row.assinatura));
    else if(row.sessao){
     await c.stripe.checkout.sessions.expire(row.sessao);
     await db.query("UPDATE public.painel_stripe SET encerrada=true,estado='expirada' WHERE id=$1 AND assinatura IS NULL",[id]);
    }else return res.sendStatus(409);
    return res.json({ok:true});
   }
   if(acao==='faturas'&&row.assinatura){
    const invoices=await c.stripe.invoices.list({subscription:row.assinatura,limit:12});
    return res.json({faturas:invoices.data.map(i=>({data:i.created,valor:i.total,status:i.status}))});
   }
   res.sendStatus(400);
  }catch{res.status(503).json({error:'Stripe indisponível. Atualize o painel e confira a configuração de teste.'});}
 }
 app.get('/api/portal/stripe',handle);
 app.post('/api/portal/stripe',handle);
}
